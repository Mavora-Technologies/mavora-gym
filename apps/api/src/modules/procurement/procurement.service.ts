import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { gymExpenses } from "../../db/schema/procurement";
import {
  branches,
  products,
  suppliers,
  purchaseOrders,
  purchaseOrderItems,
  goodsReceivedNotes,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { ForbiddenError, NotFoundError, BadRequestError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import {
  CreateSupplierInput,
  CreatePurchaseOrderInput,
  ReceiveGoodsInput,
  CreateExpenseInput,
  ReviewExpenseInput,
} from "./procurement.validation";

export class ProcurementService {
  private async resolveAuthorizedBranch(
    auth: AuthContext,
    branchId?: string | null
  ): Promise<string | null> {
    if (!branchId) return null;
    const tenantId = auth.tenantId!;
    const isAdmin =
      auth.roleSlugs.includes("gym_owner") ||
      auth.roleSlugs.includes("gym_administrator");

    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, branchId)))
      .limit(1);

    if (!branch) {
      throw new ForbiddenError("Branch does not belong to your gym tenant");
    }
    if (!isAdmin && !auth.allowedBranchIds.includes(branch.id)) {
      throw new ForbiddenError("You are not authorized for this branch");
    }
    return branch.id;
  }

  async getOverview(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, branchId);

    const supplierRows: any[] = await db
      .select()
      .from(suppliers)
      .where(eq(suppliers.tenantId, tenantId));

    const poRows: any[] = await db
      .select()
      .from(purchaseOrders)
      .where(
        resolvedBranch
          ? and(
              eq(purchaseOrders.tenantId, tenantId),
              eq(purchaseOrders.branchId, resolvedBranch)
            )
          : eq(purchaseOrders.tenantId, tenantId)
      );

    const grnRows: any[] = await db
      .select()
      .from(goodsReceivedNotes)
      .where(eq(goodsReceivedNotes.tenantId, tenantId));

    const expenseRows = await db
      .select()
      .from(gymExpenses)
      .where(
        resolvedBranch
          ? and(
              eq(gymExpenses.tenantId, tenantId),
              eq(gymExpenses.branchId, resolvedBranch)
            )
          : eq(gymExpenses.tenantId, tenantId)
      )
      .orderBy(desc(gymExpenses.expenseDate));

    const approvedExpensesCents = expenseRows
      .filter((e) => e.approvalStatus === "approved")
      .reduce((sum, e) => sum + Number(e.amountCents || 0), 0);

    const pendingExpensesCents = expenseRows
      .filter((e) => e.approvalStatus === "pending_approval")
      .reduce((sum, e) => sum + Number(e.amountCents || 0), 0);

    return {
      suppliers: supplierRows,
      purchaseOrders: poRows,
      goodsReceivedNotes: grnRows,
      expenses: expenseRows,
      totals: {
        supplierCount: supplierRows.length,
        openPurchaseOrders: poRows.filter((p) => p.status !== "received").length,
        approvedExpensesCents,
        pendingExpensesCents,
      },
    };
  }

  async createSupplier(
    auth: AuthContext,
    input: CreateSupplierInput,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [created]: any[] = await db
      .insert(suppliers)
      .values({
        tenantId,
        branchId: resolvedBranch,
        name: input.name,
        contactPerson: input.contactPerson ?? null,
        phone: input.phone ?? null,
        email: input.email || null,
        taxPin: input.taxPin ?? null,
        paymentTerms: input.paymentTerms || "net_14",
        status: "active",
      } as any)
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: resolvedBranch,
      userId: auth.userId,
      action: "procurement.supplier_created",
      resourceType: "supplier",
      resourceId: created.id,
      ipAddress,
      afterValues: { name: created.name, paymentTerms: created.paymentTerms },
    });

    return created;
  }

  async createPurchaseOrder(
    auth: AuthContext,
    input: CreatePurchaseOrderInput,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [sup] = await db
      .select()
      .from(suppliers)
      .where(and(eq(suppliers.id, input.supplierId), eq(suppliers.tenantId, tenantId)))
      .limit(1);

    if (!sup) {
      throw new NotFoundError("Supplier not found in this tenant");
    }

    const tenantProducts: any[] = await db
      .select()
      .from(products)
      .where(eq(products.tenantId, tenantId));

    const prodMap = new Map(tenantProducts.map((p) => [p.id, p]));
    let totalCents = 0;
    const resolvedItems: Array<{
      productId: string;
      productName: string;
      orderedQty: number;
      unitCostCents: number;
    }> = [];

    for (const item of input.items) {
      const prod = prodMap.get(item.productId);
      if (!prod) {
        throw new NotFoundError(`Product ${item.productId} not found in tenant catalogue`);
      }
      totalCents += item.orderedQty * item.unitCostCents;
      resolvedItems.push({
        productId: prod.id,
        productName: prod.name || prod.title || "Product",
        orderedQty: item.orderedQty,
        unitCostCents: item.unitCostCents,
      });
    }

    const poNumber = `PO-${Date.now().toString().slice(-8)}`;

    // NOTE: Creating a PO never mutates product stock; stock only increments on GRN receipt.
    const createdPo: any = await db.transaction(async (tx) => {
      const [po] = await tx
        .insert(purchaseOrders)
        .values({
          tenantId,
          branchId: resolvedBranch,
          supplierId: sup.id,
          poNumber,
          status: "ordered",
          totalAmountCents: totalCents,
          notes: input.notes ?? null,
          createdByUserId: auth.userId,
        } as any)
        .returning();

      for (const line of resolvedItems) {
        await tx.insert(purchaseOrderItems).values({
          tenantId,
          purchaseOrderId: po.id,
          productId: line.productId,
          productName: line.productName,
          orderedQty: line.orderedQty,
          receivedQty: 0,
          unitCostCents: line.unitCostCents,
        } as any);
      }

      return po;
    });

    await recordAuditLog({
      tenantId,
      branchId: resolvedBranch,
      userId: auth.userId,
      action: "procurement.po_created",
      resourceType: "purchase_order",
      resourceId: createdPo.id,
      ipAddress,
      afterValues: { poNumber, totalAmountCents: totalCents },
    });

    return createdPo;
  }

  async receiveGoods(
    auth: AuthContext,
    input: ReceiveGoodsInput,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, input.branchId);

    const existingGrns: any[] = await db
      .select()
      .from(goodsReceivedNotes)
      .where(eq(goodsReceivedNotes.tenantId, tenantId));

    const duplicate = existingGrns.find(
      (g) =>
        String(g.receivedRef || g.reference || g.grnNumber || "").toLowerCase() ===
        input.receivedRef.trim().toLowerCase()
    );
    if (duplicate) {
      throw new BadRequestError("Duplicate goods receiving reference already processed");
    }

    const [po]: any[] = await db
      .select()
      .from(purchaseOrders)
      .where(
        and(
          eq(purchaseOrders.id, input.purchaseOrderId),
          eq(purchaseOrders.tenantId, tenantId)
        )
      )
      .limit(1);

    if (!po) {
      throw new NotFoundError("Purchase order not found in this tenant");
    }

    const lines: any[] = await db
      .select()
      .from(purchaseOrderItems)
      .where(eq((purchaseOrderItems as any).purchaseOrderId, po.id));

    if (lines.length === 0) {
      throw new BadRequestError("Purchase order has no line items to receive");
    }

    const grnNumber = `GRN-${Date.now().toString().slice(-8)}`;

    const grn: any = await db.transaction(async (tx) => {
      const [createdGrn] = await tx
        .insert(goodsReceivedNotes)
        .values({
          tenantId,
          branchId: resolvedBranch || po.branchId,
          purchaseOrderId: po.id,
          grnNumber,
          receivedRef: input.receivedRef,
          receivedByUserId: auth.userId,
        } as any)
        .returning();

      for (const line of lines) {
        const ordered = Number(line.orderedQty ?? line.quantity ?? 0);
        const alreadyReceived = Number(line.receivedQty ?? 0);
        const remaining = Math.max(0, ordered - alreadyReceived);
        if (remaining <= 0) continue;

        await tx
          .update(purchaseOrderItems)
          .set({ receivedQty: ordered } as any)
          .where(eq(purchaseOrderItems.id, line.id));

        await tx
          .update(products)
          .set({
            stockQuantity: sql`COALESCE(${(products as any).stockQuantity}, 0) + ${remaining}`,
          } as any)
          .where(
            and(eq(products.id, line.productId), eq(products.tenantId, tenantId))
          );
      }

      await tx
        .update(purchaseOrders)
        .set({ status: "received" } as any)
        .where(and(eq(purchaseOrders.id, po.id), eq(purchaseOrders.tenantId, tenantId)));

      return createdGrn;
    });

    await recordAuditLog({
      tenantId,
      branchId: resolvedBranch || po.branchId,
      userId: auth.userId,
      action: "procurement.goods_received",
      resourceType: "goods_received_note",
      resourceId: grn.id,
      ipAddress,
      afterValues: { grnNumber, purchaseOrderId: po.id, receivedRef: input.receivedRef },
    });

    return grn;
  }

  async createExpense(
    auth: AuthContext,
    input: CreateExpenseInput,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, input.branchId);
    const amountCents = Math.round(Number(input.amount) * 100);

    const [created] = await db
      .insert(gymExpenses)
      .values({
        tenantId,
        branchId: resolvedBranch,
        category: input.category,
        description: input.description,
        amountCents,
        paymentMethod: input.paymentMethod || "bank_transfer",
        payee: input.payee ?? null,
        approvalStatus: "pending_approval",
        submittedByUserId: auth.userId,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: resolvedBranch,
      userId: auth.userId,
      action: "expenses.submitted",
      resourceType: "gym_expense",
      resourceId: created.id,
      ipAddress,
      afterValues: { category: created.category, amountCents },
    });

    return created;
  }

  async reviewExpense(
    auth: AuthContext,
    expenseId: string,
    input: ReviewExpenseInput,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    const [exp] = await db
      .select()
      .from(gymExpenses)
      .where(and(eq(gymExpenses.id, expenseId), eq(gymExpenses.tenantId, tenantId)))
      .limit(1);

    if (!exp) {
      throw new NotFoundError("Expense record not found");
    }

    const [updated] = await db
      .update(gymExpenses)
      .set({
        approvalStatus: input.decision,
        approvedByUserId: auth.userId,
      })
      .where(and(eq(gymExpenses.id, exp.id), eq(gymExpenses.tenantId, tenantId)))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: exp.branchId,
      userId: auth.userId,
      action: `expenses.${input.decision}`,
      resourceType: "gym_expense",
      resourceId: updated.id,
      ipAddress,
      afterValues: { approvalStatus: updated.approvalStatus },
    });

    return updated;
  }
}

export const procurementService = new ProcurementService();