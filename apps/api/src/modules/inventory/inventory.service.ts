import crypto from "crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  branches,
  suppliers,
  retailProducts,
  branchStockBalances,
  stockMovements,
  purchaseOrders,
  purchaseOrderItems,
  goodsReceivedNotes,
  users,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { z } from "zod";
import {
  createSupplierSchema,
  createProductSchema,
  adjustStockSchema,
  createPurchaseOrderSchema,
  receivePurchaseOrderSchema,
} from "./inventory.validation";

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

function generateDocNumber(prefix: "PO" | "GRN"): string {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `FBM-${prefix}-${day}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

export class InventoryService {
  private async resolveAuthorizedBranch(auth: AuthContext, requestedBranchId?: string): Promise<string> {
    const tenantId = auth.tenantId!;
    const isOwner =
      auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
    const targetBranchId = requestedBranchId || auth.activeBranchId || auth.allowedBranchIds[0];

    if (!targetBranchId) throw new BadRequestError("Branch selection is required");

    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, targetBranchId)))
      .limit(1);

    if (!branch) throw new ForbiddenError("Branch does not belong to your organization");
    if (!isOwner && !auth.allowedBranchIds.includes(branch.id)) {
      throw new ForbiddenError("You are not authorized for this branch");
    }
    return branch.id;
  }

  // ================= 1. SUPPLIERS =================

  async listSuppliers(auth: AuthContext) {
    return db
      .select()
      .from(suppliers)
      .where(and(eq(suppliers.tenantId, auth.tenantId!), eq(suppliers.isActive, true)))
      .orderBy(suppliers.name);
  }

  async createSupplier(
    auth: AuthContext,
    input: z.infer<typeof createSupplierSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [created] = await db
      .insert(suppliers)
      .values({
        tenantId,
        name: input.name,
        contactPerson: input.contactPerson ?? null,
        phone: input.phone,
        email: input.email ? input.email.toLowerCase() : null,
        address: input.address ?? null,
        taxPin: input.taxPin ?? null,
        paymentTermsDays: input.paymentTermsDays,
        isActive: true,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      userId: auth.userId,
      action: "supplier.created",
      resourceType: "supplier",
      resourceId: created.id,
      ipAddress,
      afterValues: { name: created.name },
    });

    return created;
  }

  // ================= 2. PRODUCT CATALOGUE & BRANCH STOCK =================

  async listProducts(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranchId = await this.resolveAuthorizedBranch(auth, branchId);

    const [products, balances] = await Promise.all([
      db
        .select()
        .from(retailProducts)
        .where(and(eq(retailProducts.tenantId, tenantId), eq(retailProducts.isActive, true)))
        .orderBy(retailProducts.category, retailProducts.name),
      db
        .select()
        .from(branchStockBalances)
        .where(
          and(
            eq(branchStockBalances.tenantId, tenantId),
            eq(branchStockBalances.branchId, resolvedBranchId)
          )
        ),
    ]);

    const stockMap = new Map(balances.map((b) => [b.productId, b.quantityOnHand]));

    return products.map((p) => {
      const currentStock = stockMap.get(p.id) ?? 0;
      return {
        ...p,
        costPrice: p.costPriceCents / 100,
        sellingPrice: p.sellingPriceCents / 100,
        currentStock,
        isLowStock: currentStock <= p.reorderLevel,
        valuation: (currentStock * p.costPriceCents) / 100,
      };
    });
  }

  async createProduct(
    auth: AuthContext,
    input: z.infer<typeof createProductSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);
    const normalizedSku = input.sku.toUpperCase();

    const [dup] = await db
      .select({ id: retailProducts.id })
      .from(retailProducts)
      .where(and(eq(retailProducts.tenantId, tenantId), eq(retailProducts.sku, normalizedSku)))
      .limit(1);
    if (dup) throw new ConflictError(`SKU "${normalizedSku}" already exists`);

    return db.transaction(async (tx) => {
      const [product] = await tx
        .insert(retailProducts)
        .values({
          tenantId,
          supplierId: input.supplierId || null,
          sku: normalizedSku,
          barcode: input.barcode ?? null,
          name: input.name,
          category: input.category,
          brand: input.brand ?? null,
          unitOfMeasure: input.unitOfMeasure,
          costPriceCents: toCents(input.costPrice),
          sellingPriceCents: toCents(input.sellingPrice),
          reorderLevel: input.reorderLevel,
          isActive: true,
        })
        .returning();

      await tx
        .insert(branchStockBalances)
        .values({
          tenantId,
          branchId,
          productId: product.id,
          quantityOnHand: input.openingStock,
        })
        .onConflictDoUpdate({
          target: [
            branchStockBalances.tenantId,
            branchStockBalances.branchId,
            branchStockBalances.productId,
          ],
          set: {
            quantityOnHand: sql`${branchStockBalances.quantityOnHand} + ${input.openingStock}`,
            updatedAt: new Date(),
          },
        });

      if (input.openingStock > 0) {
        await tx.insert(stockMovements).values({
          tenantId,
          branchId,
          productId: product.id,
          movementType: "opening_balance",
          quantityDelta: input.openingStock,
          balanceAfter: input.openingStock,
          referenceType: "product_creation",
          referenceId: product.id,
          reason: "Opening stock balance",
          performedByUserId: auth.userId,
        });
      }

      await recordAuditLog(
        {
          tenantId,
          branchId,
          userId: auth.userId,
          action: "product.created",
          resourceType: "retail_product",
          resourceId: product.id,
          ipAddress,
          afterValues: { sku: product.sku, name: product.name, openingStock: input.openingStock },
        },
        tx
      );

      return product;
    });
  }

  async adjustStock(
    auth: AuthContext,
    input: z.infer<typeof adjustStockSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    return db.transaction(async (tx) => {
      const [product] = await tx
        .select()
        .from(retailProducts)
        .where(and(eq(retailProducts.tenantId, tenantId), eq(retailProducts.id, input.productId)))
        .limit(1);
      if (!product) throw new NotFoundError("Product not found");

      const [existingBalance] = await tx
        .select()
        .from(branchStockBalances)
        .where(
          and(
            eq(branchStockBalances.tenantId, tenantId),
            eq(branchStockBalances.branchId, branchId),
            eq(branchStockBalances.productId, product.id)
          )
        )
        .limit(1);

      const currentQty = existingBalance?.quantityOnHand ?? 0;
      const nextQty = currentQty + input.quantityDelta;
      if (nextQty < 0) {
        throw new BadRequestError(
          `Insufficient stock (${currentQty} on hand) for adjustment of ${input.quantityDelta}`
        );
      }

      if (existingBalance) {
        await tx
          .update(branchStockBalances)
          .set({ quantityOnHand: nextQty, updatedAt: new Date() })
          .where(eq(branchStockBalances.id, existingBalance.id));
      } else {
        await tx.insert(branchStockBalances).values({
          tenantId,
          branchId,
          productId: product.id,
          quantityOnHand: nextQty,
        });
      }

      const [movement] = await tx
        .insert(stockMovements)
        .values({
          tenantId,
          branchId,
          productId: product.id,
          movementType: input.movementType,
          quantityDelta: input.quantityDelta,
          balanceAfter: nextQty,
          referenceType: "manual_adjustment",
          reason: input.reason,
          performedByUserId: auth.userId,
        })
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId,
          userId: auth.userId,
          action: "inventory.stock_adjusted",
          resourceType: "stock_movement",
          resourceId: movement.id,
          ipAddress,
          afterValues: {
            productId: product.id,
            movementType: input.movementType,
            quantityDelta: input.quantityDelta,
            balanceAfter: nextQty,
          },
        },
        tx
      );

      return movement;
    });
  }

  async listStockMovements(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranchId = await this.resolveAuthorizedBranch(auth, branchId);

    return db
      .select({
        id: stockMovements.id,
        productName: retailProducts.name,
        sku: retailProducts.sku,
        movementType: stockMovements.movementType,
        quantityDelta: stockMovements.quantityDelta,
        balanceAfter: stockMovements.balanceAfter,
        reason: stockMovements.reason,
        createdAt: stockMovements.createdAt,
        actorName: sql<string | null>`CASE WHEN ${users.id} IS NOT NULL THEN ${users.firstName} || ' ' || ${users.lastName} ELSE NULL END`,
      })
      .from(stockMovements)
      .innerJoin(
        retailProducts,
        and(eq(stockMovements.productId, retailProducts.id), eq(retailProducts.tenantId, tenantId))
      )
      .leftJoin(users, eq(stockMovements.performedByUserId, users.id))
      .where(
        and(eq(stockMovements.tenantId, tenantId), eq(stockMovements.branchId, resolvedBranchId))
      )
      .orderBy(desc(stockMovements.createdAt))
      .limit(100);
  }

  // ================= 3. PROCUREMENT: PO -> GOODS RECEIVING (GRN) =================

  async listPurchaseOrders(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranchId = await this.resolveAuthorizedBranch(auth, branchId);

    const pos = await db
      .select({
        po: purchaseOrders,
        supplierName: suppliers.name,
      })
      .from(purchaseOrders)
      .innerJoin(
        suppliers,
        and(eq(purchaseOrders.supplierId, suppliers.id), eq(suppliers.tenantId, tenantId))
      )
      .where(
        and(eq(purchaseOrders.tenantId, tenantId), eq(purchaseOrders.branchId, resolvedBranchId))
      )
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(100);

    const poIds = pos.map((p) => p.po.id);
    const items =
      poIds.length > 0
        ? await db
            .select({
              item: purchaseOrderItems,
              productName: retailProducts.name,
              sku: retailProducts.sku,
            })
            .from(purchaseOrderItems)
            .innerJoin(
              retailProducts,
              and(
                eq(purchaseOrderItems.productId, retailProducts.id),
                eq(retailProducts.tenantId, tenantId)
              )
            )
            .where(
              and(
                eq(purchaseOrderItems.tenantId, tenantId),
                inArray(purchaseOrderItems.purchaseOrderId, poIds)
              )
            )
        : [];

    return pos.map(({ po, supplierName }) => ({
      ...po,
      supplierName,
      totalCost: po.totalCostCents / 100,
      items: items
        .filter((i) => i.item.purchaseOrderId === po.id)
        .map((i) => ({
          ...i.item,
          productName: i.productName,
          sku: i.sku,
          unitCost: i.item.unitCostCents / 100,
          remainingToReceive: Math.max(0, i.item.quantityOrdered - i.item.quantityReceived),
        })),
    }));
  }

  /**
   * Creates a Purchase Order ONLY.
   * Strictly NEVER increases available stock before Goods Receiving (GRN).
   */
  async createPurchaseOrder(
    auth: AuthContext,
    input: z.infer<typeof createPurchaseOrderSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    return db.transaction(async (tx) => {
      const [supplier] = await tx
        .select({ id: suppliers.id })
        .from(suppliers)
        .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, input.supplierId)))
        .limit(1);
      if (!supplier) throw new NotFoundError("Supplier not found");

      const prodIds = Array.from(new Set(input.items.map((i) => i.productId)));
      const validProds = await tx
        .select({ id: retailProducts.id })
        .from(retailProducts)
        .where(and(eq(retailProducts.tenantId, tenantId), inArray(retailProducts.id, prodIds)));
      if (validProds.length !== prodIds.length) {
        throw new BadRequestError("One or more products do not belong to this organization");
      }

      let totalCostCents = 0;
      const prepared = input.items.map((i) => {
        const unitCostCents = toCents(i.unitCost);
        const lineTotalCents = unitCostCents * i.quantityOrdered;
        totalCostCents += lineTotalCents;
        return { ...i, unitCostCents, lineTotalCents };
      });

      const [po] = await tx
        .insert(purchaseOrders)
        .values({
          tenantId,
          branchId,
          supplierId: supplier.id,
          poNumber: generateDocNumber("PO"),
          status: "approved",
          totalCostCents,
          notes: input.notes ?? null,
          createdByUserId: auth.userId,
          approvedByUserId: auth.userId,
        })
        .returning();

      await tx.insert(purchaseOrderItems).values(
        prepared.map((p) => ({
          tenantId,
          purchaseOrderId: po.id,
          productId: p.productId,
          quantityOrdered: p.quantityOrdered,
          quantityReceived: 0,
          unitCostCents: p.unitCostCents,
          lineTotalCents: p.lineTotalCents,
        }))
      );

      await recordAuditLog(
        {
          tenantId,
          branchId,
          userId: auth.userId,
          action: "procurement.po_created",
          resourceType: "purchase_order",
          resourceId: po.id,
          ipAddress,
          afterValues: { poNumber: po.poNumber, totalCostCents },
        },
        tx
      );

      return po;
    });
  }

  /**
   * Goods Receiving Note (GRN):
   * Validates remaining quantities (preventing over-receiving / duplicate receiving),
   * increments branch stock balances, and writes immutable purchase_receipt stock movements.
   */
  async receivePurchaseOrder(
    auth: AuthContext,
    purchaseOrderId: string,
    input: z.infer<typeof receivePurchaseOrderSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [po] = await tx
        .select()
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.tenantId, tenantId), eq(purchaseOrders.id, purchaseOrderId)))
        .limit(1);

      if (!po) throw new NotFoundError("Purchase order not found");
      if (po.status === "received" || po.status === "cancelled") {
        throw new BadRequestError(`Cannot receive goods on a ${po.status} purchase order`);
      }

      const poItems = await tx
        .select()
        .from(purchaseOrderItems)
        .where(
          and(
            eq(purchaseOrderItems.tenantId, tenantId),
            eq(purchaseOrderItems.purchaseOrderId, po.id)
          )
        );
      const itemMap = new Map(poItems.map((i) => [i.id, i]));

      const [grn] = await tx
        .insert(goodsReceivedNotes)
        .values({
          tenantId,
          branchId: po.branchId,
          purchaseOrderId: po.id,
          grnNumber: generateDocNumber("GRN"),
          supplierInvoiceRef: input.supplierInvoiceRef ?? null,
          notes: input.notes ?? null,
          receivedByUserId: auth.userId,
        })
        .returning();

      for (const reqItem of input.items) {
        const line = itemMap.get(reqItem.purchaseOrderItemId);
        if (!line) throw new NotFoundError("Purchase order line item not found");

        const remaining = line.quantityOrdered - line.quantityReceived;
        if (reqItem.quantityReceivedNow > remaining) {
          throw new BadRequestError(
            `Cannot receive ${reqItem.quantityReceivedNow}; only ${remaining} remaining on PO line`
          );
        }

        await tx
          .update(purchaseOrderItems)
          .set({ quantityReceived: line.quantityReceived + reqItem.quantityReceivedNow })
          .where(eq(purchaseOrderItems.id, line.id));

        const [bal] = await tx
          .select()
          .from(branchStockBalances)
          .where(
            and(
              eq(branchStockBalances.tenantId, tenantId),
              eq(branchStockBalances.branchId, po.branchId),
              eq(branchStockBalances.productId, line.productId)
            )
          )
          .limit(1);

        const nextBalance = (bal?.quantityOnHand ?? 0) + reqItem.quantityReceivedNow;
        if (bal) {
          await tx
            .update(branchStockBalances)
            .set({ quantityOnHand: nextBalance, updatedAt: new Date() })
            .where(eq(branchStockBalances.id, bal.id));
        } else {
          await tx.insert(branchStockBalances).values({
            tenantId,
            branchId: po.branchId,
            productId: line.productId,
            quantityOnHand: nextBalance,
          });
        }

        await tx.insert(stockMovements).values({
          tenantId,
          branchId: po.branchId,
          productId: line.productId,
          movementType: "purchase_receipt",
          quantityDelta: reqItem.quantityReceivedNow,
          balanceAfter: nextBalance,
          referenceType: "goods_received_note",
          referenceId: grn.id,
          reason: `GRN ${grn.grnNumber} for PO ${po.poNumber}`,
          performedByUserId: auth.userId,
        });
      }

      const refreshedItems = await tx
        .select()
        .from(purchaseOrderItems)
        .where(
          and(
            eq(purchaseOrderItems.tenantId, tenantId),
            eq(purchaseOrderItems.purchaseOrderId, po.id)
          )
        );
      const allReceived = refreshedItems.every((i) => i.quantityReceived >= i.quantityOrdered);

      await tx
        .update(purchaseOrders)
        .set({
          status: allReceived ? "received" : "partially_received",
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, po.id));

      await recordAuditLog(
        {
          tenantId,
          branchId: po.branchId,
          userId: auth.userId,
          action: "procurement.goods_received",
          resourceType: "goods_received_note",
          resourceId: grn.id,
          ipAddress,
          afterValues: {
            grnNumber: grn.grnNumber,
            poNumber: po.poNumber,
            poStatus: allReceived ? "received" : "partially_received",
          },
        },
        tx
      );

      return { grn, status: allReceived ? "received" : "partially_received" };
    });
  }
}

export const inventoryService = new InventoryService();