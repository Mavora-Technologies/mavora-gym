import crypto from "crypto";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import * as schema from "../../db/schema";
import {
  branches,
  cashRegisters,
  retailProducts,
  branchStockBalances,
  stockMovements,
  sales,
  saleItems,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import {
  openShiftSchema,
  closeShiftSchema,
  checkoutRetailSchema,
  checkoutSchema,
  suspendCartSchema,
  createRefundSchema,
} from "./pos.validation";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const shiftsTable: any = (schema as any).shifts ?? (schema as any).cashShifts;

const ALLOWED_REVENUE_CATEGORIES = new Set([
  "membership",
  "personal_training",
  "classes",
  "day_pass",
  "retail",
  "supplements",
  "gear",
  "other",
]);

function normalizeRevenueCategory(raw?: string | null): string {
  if (!raw) return "retail";
  const normalized = raw.trim().toLowerCase();
  if (normalized === "supplements_gear" || normalized === "supplements & gear") {
    return "retail";
  }
  return ALLOWED_REVENUE_CATEGORIES.has(normalized) ? normalized : "retail";
}

function generateReceiptNumber(): string {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `FBM-RCP-${day}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractRows<T = any>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows: unknown }).rows)
  ) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export class PosService {
  private ensureShiftsTable() {
    if (!shiftsTable) {
      throw new Error(
        "Shifts table is not exported from ../../db/schema. Export `shifts` from apps/api/src/db/schema/index.ts."
      );
    }
  }

  private async resolveAuthorizedBranch(
    auth: AuthContext,
    requestedBranchId?: string
  ): Promise<string> {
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

  // ================= SALES & GENERAL POS CHECKOUT =================

  async listSales(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranchId = await this.resolveAuthorizedBranch(auth, branchId);

    return extractRows(
      await db
        .select()
        .from(sales)
        .where(and(eq(sales.tenantId, tenantId), eq(sales.branchId, resolvedBranchId)))
        .orderBy(desc(sales.soldAt))
        .limit(50)
    );
  }

  async checkout(auth: AuthContext, input: z.infer<typeof checkoutSchema>, ipAddress?: string) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    return db.transaction(async (tx) => {
      const subtotalCents =
        input.subtotal > 0
          ? toCents(input.subtotal)
          : input.items.reduce((sum, i) => sum + toCents(i.lineTotal ?? i.unitPrice * i.quantity), 0);
      const discountCents = toCents(input.discount);
      const totalCents = Math.max(
        0,
        input.total > 0 ? toCents(input.total) : subtotalCents - discountCents
      );
      const paidCents = toCents(input.paid > 0 ? input.paid : totalCents);
      const balanceDueCents = Math.max(0, totalCents - paidCents);
      const receiptNumber = generateReceiptNumber();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const saleValues: any = {
        tenantId,
        branchId,
        memberId: input.memberId ?? null,
        cashierId: auth.userId,
        receiptNumber,
        revenueCategory: normalizeRevenueCategory(input.revenueCategory),
        subtotalCents,
        discountCents,
        taxCents: 0,
        totalCents,
        paidCents,
        balanceDueCents,
        status: balanceDueCents === 0 ? "paid" : "partial",
        soldAt: new Date(),
      };

      const [sale] = extractRows(await tx.insert(sales).values(saleValues).returning());

      for (const item of input.items) {
        const unitPriceCents = toCents(item.unitPrice);
        const lineTotalCents =
          item.lineTotal !== undefined ? toCents(item.lineTotal) : unitPriceCents * item.quantity;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const itemValues: any = {
          tenantId,
          saleId: sale.id,
          productId: item.productId ?? null,
          description: item.name,
          quantity: item.quantity,
          unitPriceCents,
          lineTotalCents,
          totalCents: lineTotalCents,
        };
        await tx.insert(saleItems).values(itemValues);

        if (item.productId) {
          const [bal] = extractRows(
            await tx
              .select()
              .from(branchStockBalances)
              .where(
                and(
                  eq(branchStockBalances.tenantId, tenantId),
                  eq(branchStockBalances.branchId, branchId),
                  eq(branchStockBalances.productId, item.productId)
                )
              )
              .limit(1)
          );

          const currentStock = bal?.quantityOnHand ?? 0;
          if (currentStock < item.quantity) {
            throw new BadRequestError(
              `Insufficient stock for ${item.name}: ${currentStock} on hand, ${item.quantity} requested`
            );
          }

          const nextStock = currentStock - item.quantity;
          if (bal) {
            await tx
              .update(branchStockBalances)
              .set({ quantityOnHand: nextStock, updatedAt: new Date() })
              .where(eq(branchStockBalances.id, bal.id));
          }

          await tx.insert(stockMovements).values({
            tenantId,
            branchId,
            productId: item.productId,
            movementType: "retail_sale",
            quantityDelta: -item.quantity,
            balanceAfter: nextStock,
            referenceType: "pos_sale",
            referenceId: sale.id,
            reason: `POS sale ${sale.receiptNumber} (${input.paymentMethod}${
              input.paymentReference ? `:${input.paymentReference}` : ""
            })`,
            performedByUserId: auth.userId,
          });
        }
      }

      await recordAuditLog(
        {
          tenantId,
          branchId,
          userId: auth.userId,
          action: "pos.sale_completed",
          resourceType: "sale",
          resourceId: sale.id,
          ipAddress,
          afterValues: {
            receiptNumber: sale.receiptNumber,
            paymentMethod: input.paymentMethod,
            paymentReference: input.paymentReference ?? null,
            totalCents: sale.totalCents,
          },
        },
        tx
      );

      return sale;
    });
  }

  async suspendCart(
    auth: AuthContext,
    input: z.infer<typeof suspendCartSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);
    const cartId = crypto.randomUUID();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "pos.cart_suspended",
      resourceType: "suspended_cart",
      resourceId: cartId,
      ipAddress,
      afterValues: {
        label: input.label ?? "Held Cart",
        memberId: input.memberId ?? null,
        items: input.items,
      },
    });

    return { id: cartId, label: input.label ?? "Held Cart", items: input.items };
  }

  async listSuspendedCarts(_auth: AuthContext, _branchId?: string) {
    return [];
  }

  async recoverSuspendedCart(_auth: AuthContext, cartId: string) {
    return { id: cartId, recovered: true };
  }

  async createRefund(
    auth: AuthContext,
    input: z.infer<typeof createRefundSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [sale] = extractRows(
        await tx
          .select()
          .from(sales)
          .where(and(eq(sales.id, input.saleId), eq(sales.tenantId, tenantId)))
          .limit(1)
      );
      if (!sale) throw new NotFoundError("Sale not found");

      const refundCents = toCents(input.amount);
      const nextPaid = Math.max(0, (sale.paidCents ?? 0) - refundCents);

      const [updated] = extractRows(
        await tx
          .update(sales)
          .set({
            paidCents: nextPaid,
            status: nextPaid === 0 ? "refunded" : sale.status,
          })
          .where(and(eq(sales.id, sale.id), eq(sales.tenantId, tenantId)))
          .returning()
      );

      await recordAuditLog(
        {
          tenantId,
          branchId: sale.branchId,
          userId: auth.userId,
          action: "pos.sale_refunded",
          resourceType: "sale",
          resourceId: sale.id,
          ipAddress,
          afterValues: { refundCents, reason: input.reason },
        },
        tx
      );

      return updated;
    });
  }

  async listRefunds(_auth: AuthContext) {
    return [];
  }

  // ================= CASH REGISTERS & SHIFTS =================

  async listRegisters(auth: AuthContext, branchId?: string) {
    this.ensureShiftsTable();
    const tenantId = auth.tenantId!;
    const resolvedBranchId = await this.resolveAuthorizedBranch(auth, branchId);

    const registers = extractRows(
      await db
        .select()
        .from(cashRegisters)
        .where(
          and(eq(cashRegisters.tenantId, tenantId), eq(cashRegisters.branchId, resolvedBranchId))
        )
        .orderBy(cashRegisters.name)
    );

    const openShifts = extractRows(
      await db
        .select()
        .from(shiftsTable)
        .where(
          and(
            eq(shiftsTable.tenantId, tenantId),
            eq(shiftsTable.branchId, resolvedBranchId),
            eq(shiftsTable.status, "open")
          )
        )
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const openByRegister = new Map<string, any>(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      openShifts.map((s: any) => [s.registerId, s])
    );

    return registers.map((reg) => ({
      ...reg,
      activeShift: openByRegister.get(reg.id) ?? null,
    }));
  }

  async listShifts(auth: AuthContext, branchId?: string) {
    this.ensureShiftsTable();
    const tenantId = auth.tenantId!;
    const resolvedBranchId = await this.resolveAuthorizedBranch(auth, branchId);

    return extractRows(
      await db
        .select()
        .from(shiftsTable)
        .where(and(eq(shiftsTable.tenantId, tenantId), eq(shiftsTable.branchId, resolvedBranchId)))
        .orderBy(desc(shiftsTable.openedAt))
        .limit(50)
    );
  }

  async openShift(auth: AuthContext, input: z.infer<typeof openShiftSchema>, ipAddress?: string) {
    this.ensureShiftsTable();
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    return db.transaction(async (tx) => {
      const [reg] = extractRows(
        await tx
          .select()
          .from(cashRegisters)
          .where(
            and(
              eq(cashRegisters.id, input.registerId),
              eq(cashRegisters.tenantId, tenantId),
              eq(cashRegisters.branchId, branchId)
            )
          )
          .limit(1)
      );

      if (!reg || !reg.isActive) {
        throw new NotFoundError("Active cash register not found for this branch");
      }

      const [existingOpen] = extractRows(
        await tx
          .select({ id: shiftsTable.id })
          .from(shiftsTable)
          .where(
            and(
              eq(shiftsTable.tenantId, tenantId),
              eq(shiftsTable.registerId, reg.id),
              eq(shiftsTable.status, "open")
            )
          )
          .limit(1)
      );

      if (existingOpen) {
        throw new ConflictError("This register already has an open shift");
      }

      const [created] = extractRows(
        await tx
          .insert(shiftsTable)
          .values({
            tenantId,
            branchId,
            registerId: reg.id,
            openedByUserId: auth.userId,
            openingFloatCents: input.openingFloatCents,
            expectedCashCents: input.openingFloatCents,
            status: "open",
          })
          .returning()
      );

      await recordAuditLog(
        {
          tenantId,
          branchId,
          userId: auth.userId,
          action: "shift.opened",
          resourceType: "shift",
          resourceId: created.id,
          ipAddress,
          afterValues: {
            registerId: reg.id,
            openingFloatCents: created.openingFloatCents,
          },
        },
        tx
      );

      return created;
    });
  }

  async closeShift(
    auth: AuthContext,
    shiftId: string,
    input: z.infer<typeof closeShiftSchema>,
    ipAddress?: string
  ) {
    this.ensureShiftsTable();
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [shift] = extractRows(
        await tx
          .select()
          .from(shiftsTable)
          .where(and(eq(shiftsTable.id, shiftId), eq(shiftsTable.tenantId, tenantId)))
          .limit(1)
      );

      if (!shift) throw new NotFoundError("Shift not found");
      if (shift.status === "closed") {
        throw new ConflictError("Shift is already closed and locked");
      }

      const isOwner =
        auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
      if (!isOwner && !auth.allowedBranchIds.includes(shift.branchId)) {
        throw new ForbiddenError("You are not authorized for this branch");
      }

      let cashSalesCents = input.cashSalesCents ?? 0;
      if (input.cashSalesCents === undefined) {
        const paidRows = extractRows<{ paidCents: number | null }>(
          await tx
            .select({ paidCents: sales.paidCents })
            .from(sales)
            .where(
              and(
                eq(sales.tenantId, tenantId),
                eq(sales.branchId, shift.branchId),
                eq(sales.status, "paid"),
                gte(sales.soldAt, shift.openedAt)
              )
            )
        );
        cashSalesCents = paidRows.reduce((sum, r) => sum + (r.paidCents ?? 0), 0);
      }

      const expectedCashCents =
        shift.openingFloatCents +
        cashSalesCents +
        input.cashInflowsCents -
        input.cashRefundsCents -
        input.authorizedCashOutflowsCents;

      const varianceCents = input.actualCashCents - expectedCashCents;
      const reason = (input.varianceReason ?? "").trim();

      if (varianceCents !== 0 && !reason) {
        throw new BadRequestError(
          `Cash variance of ${(varianceCents / 100).toFixed(2)} requires a variance reason`
        );
      }

      const [closed] = extractRows(
        await tx
          .update(shiftsTable)
          .set({
            closedByUserId: auth.userId,
            expectedCashCents,
            actualCashCents: input.actualCashCents,
            varianceCents,
            varianceReason: reason || null,
            status: "closed",
            closedAt: new Date(),
          })
          .where(and(eq(shiftsTable.id, shift.id), eq(shiftsTable.tenantId, tenantId)))
          .returning()
      );

      await recordAuditLog(
        {
          tenantId,
          branchId: shift.branchId,
          userId: auth.userId,
          action: "shift.closed",
          resourceType: "shift",
          resourceId: shift.id,
          ipAddress,
          afterValues: {
            openingFloatCents: shift.openingFloatCents,
            cashSalesCents,
            expectedCashCents,
            actualCashCents: input.actualCashCents,
            varianceCents,
            varianceReason: closed.varianceReason,
          },
        },
        tx
      );

      return {
        ...closed,
        cashSalesCents,
        cashInflowsCents: input.cashInflowsCents,
        cashRefundsCents: input.cashRefundsCents,
        authorizedCashOutflowsCents: input.authorizedCashOutflowsCents,
      };
    });
  }

  // ================= RETAIL POS CHECKOUT -> STOCK DEDUCTION =================

  async checkoutRetail(
    auth: AuthContext,
    input: z.infer<typeof checkoutRetailSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    return db.transaction(async (tx) => {
      if (input.shiftId && shiftsTable) {
        const [activeShift] = extractRows(
          await tx
            .select({ id: shiftsTable.id })
            .from(shiftsTable)
            .where(
              and(
                eq(shiftsTable.id, input.shiftId),
                eq(shiftsTable.tenantId, tenantId),
                eq(shiftsTable.branchId, branchId),
                eq(shiftsTable.status, "open")
              )
            )
            .limit(1)
        );
        if (!activeShift) {
          throw new BadRequestError("Provided shift is not open for this branch");
        }
      }

      const qtyByProduct = new Map<string, number>();
      for (const line of input.items) {
        qtyByProduct.set(line.productId, (qtyByProduct.get(line.productId) ?? 0) + line.quantity);
      }
      const productIds = Array.from(qtyByProduct.keys());

      const products = extractRows(
        await tx
          .select()
          .from(retailProducts)
          .where(
            and(
              eq(retailProducts.tenantId, tenantId),
              eq(retailProducts.isActive, true),
              inArray(retailProducts.id, productIds)
            )
          )
      );

      if (products.length !== productIds.length) {
        throw new BadRequestError("One or more products are invalid or inactive");
      }

      const balances = extractRows(
        await tx
          .select()
          .from(branchStockBalances)
          .where(
            and(
              eq(branchStockBalances.tenantId, tenantId),
              eq(branchStockBalances.branchId, branchId),
              inArray(branchStockBalances.productId, productIds)
            )
          )
      );
      const balanceMap = new Map(balances.map((b) => [b.productId, b]));

      let subtotalCents = 0;
      const lineCalculations = products.map((prod) => {
        const qty = qtyByProduct.get(prod.id)!;
        const bal = balanceMap.get(prod.id);
        const currentStock = bal?.quantityOnHand ?? 0;

        if (currentStock < qty) {
          throw new BadRequestError(
            `Insufficient stock for ${prod.name} (${prod.sku}): ${currentStock} on hand, ${qty} requested`
          );
        }

        const unitPriceCents = prod.sellingPriceCents;
        const lineTotalCents = unitPriceCents * qty;
        subtotalCents += lineTotalCents;

        return {
          product: prod,
          balanceRecord: bal,
          quantity: qty,
          currentStock,
          nextStock: currentStock - qty,
          unitPriceCents,
          lineTotalCents,
        };
      });

      if (input.discountCents > subtotalCents) {
        throw new BadRequestError("Discount cannot exceed cart subtotal");
      }

      const totalCents = subtotalCents - input.discountCents;
      const receiptNumber = generateReceiptNumber();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const saleValues: any = {
        tenantId,
        branchId,
        memberId: input.memberId ?? null,
        cashierId: auth.userId,
        receiptNumber,
        revenueCategory: "retail",
        subtotalCents,
        discountCents: input.discountCents,
        taxCents: 0,
        totalCents,
        paidCents: totalCents,
        balanceDueCents: 0,
        status: "paid",
        soldAt: new Date(),
      };

      const [sale] = extractRows(await tx.insert(sales).values(saleValues).returning());

      for (const calc of lineCalculations) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const itemValues: any = {
          tenantId,
          saleId: sale.id,
          productId: calc.product.id,
          description: calc.product.name,
          quantity: calc.quantity,
          unitPriceCents: calc.unitPriceCents,
          lineTotalCents: calc.lineTotalCents,
          totalCents: calc.lineTotalCents,
        };
        await tx.insert(saleItems).values(itemValues);

        if (calc.balanceRecord) {
          await tx
            .update(branchStockBalances)
            .set({
              quantityOnHand: calc.nextStock,
              updatedAt: new Date(),
            })
            .where(eq(branchStockBalances.id, calc.balanceRecord.id));
        }

        await tx.insert(stockMovements).values({
          tenantId,
          branchId,
          productId: calc.product.id,
          movementType: "retail_sale",
          quantityDelta: -calc.quantity,
          balanceAfter: calc.nextStock,
          referenceType: "pos_sale",
          referenceId: sale.id,
          reason: `POS sale ${sale.receiptNumber} (${input.paymentMethod}${
            input.paymentReference ? `:${input.paymentReference}` : ""
          })`,
          performedByUserId: auth.userId,
        });
      }

      await recordAuditLog(
        {
          tenantId,
          branchId,
          userId: auth.userId,
          action: "pos.retail_sale_completed",
          resourceType: "sale",
          resourceId: sale.id,
          ipAddress,
          afterValues: {
            receiptNumber: sale.receiptNumber,
            paymentMethod: input.paymentMethod,
            paymentReference: input.paymentReference ?? null,
            totalCents: sale.totalCents,
            itemCount: lineCalculations.length,
          },
        },
        tx
      );

      return {
        sale,
        items: lineCalculations.map((c) => ({
          productId: c.product.id,
          sku: c.product.sku,
          name: c.product.name,
          quantity: c.quantity,
          unitPriceCents: c.unitPriceCents,
          lineTotalCents: c.lineTotalCents,
          remainingStock: c.nextStock,
        })),
      };
    });
  }
}

export const posService = new PosService();