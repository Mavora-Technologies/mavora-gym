import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  branches,
  operationalExpenses,
  cashRegisters,
  cashShifts,
  cashShiftMovements,
  sales,
  payments,
  posRefunds,
  users,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { z } from "zod";
import {
  createExpenseSchema,
  updateExpenseStatusSchema,
  createRegisterSchema,
  openShiftSchema,
  recordCashMovementSchema,
  closeShiftSchema,
} from "./finance.validation";

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

function parseDateFilter(value?: string): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestError(`Invalid date filter: ${value}`);
  }
  return parsed;
}

export class FinanceService {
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

  // ================= 1. FINANCIAL SUMMARY =================

  async getFinancialSummary(
    auth: AuthContext,
    options?: { branchId?: string; startDate?: string; endDate?: string }
  ) {
    const tenantId = auth.tenantId!;
    const resolvedBranchId = options?.branchId
      ? await this.resolveAuthorizedBranch(auth, options.branchId)
      : undefined;

    const startDt = parseDateFilter(options?.startDate);
    const endDt = parseDateFilter(options?.endDate);

    const salesConds = [eq(sales.tenantId, tenantId)];
    const expConds = [
      eq(operationalExpenses.tenantId, tenantId),
      eq(operationalExpenses.status, "paid"),
    ];
    const refConds = [
      eq(posRefunds.tenantId, tenantId),
      eq(posRefunds.status, "processed"),
    ];

    if (resolvedBranchId) {
      salesConds.push(eq(sales.branchId, resolvedBranchId));
      expConds.push(eq(operationalExpenses.branchId, resolvedBranchId));
      refConds.push(eq(posRefunds.branchId, resolvedBranchId));
    }

    if (startDt) {
      salesConds.push(gte(sales.soldAt, startDt));
      expConds.push(gte(operationalExpenses.expenseDate, startDt));
      refConds.push(gte(posRefunds.processedAt, startDt));
    }

    if (endDt) {
      salesConds.push(lte(sales.soldAt, endDt));
      expConds.push(lte(operationalExpenses.expenseDate, endDt));
      refConds.push(lte(posRefunds.processedAt, endDt));
    }

    const [[revRow], [expRow], [refRow]] = await Promise.all([
      db
        .select({
          grossCents: sql<number>`COALESCE(SUM(${sales.subtotalCents}), 0)::int`,
          discountCents: sql<number>`COALESCE(SUM(${sales.discountCents}), 0)::int`,
          netSalesCents: sql<number>`COALESCE(SUM(${sales.totalCents}), 0)::int`,
          collectedCents: sql<number>`COALESCE(SUM(${sales.paidCents}), 0)::int`,
          outstandingCents: sql<number>`COALESCE(SUM(${sales.balanceDueCents}), 0)::int`,
        })
        .from(sales)
        .where(and(...salesConds)),
      db
        .select({
          totalExpensesCents: sql<number>`COALESCE(SUM(${operationalExpenses.amountCents}), 0)::int`,
        })
        .from(operationalExpenses)
        .where(and(...expConds)),
      db
        .select({
          totalRefundsCents: sql<number>`COALESCE(SUM(${posRefunds.amountCents}), 0)::int`,
        })
        .from(posRefunds)
        .where(and(...refConds)),
    ]);

    const grossRevenue = (revRow?.grossCents ?? 0) / 100;
    const discounts = (revRow?.discountCents ?? 0) / 100;
    const refunds = (refRow?.totalRefundsCents ?? 0) / 100;
    const netRevenue = Math.max(0, (revRow?.netSalesCents ?? 0) / 100 - refunds);
    const cashCollected = (revRow?.collectedCents ?? 0) / 100;
    const outstandingReceivables = (revRow?.outstandingCents ?? 0) / 100;
    const operatingExpenses = (expRow?.totalExpensesCents ?? 0) / 100;
    const operatingResult = netRevenue - operatingExpenses;

    return {
      grossRevenue,
      discounts,
      refunds,
      netRevenue,
      cashCollected,
      outstandingReceivables,
      operatingExpenses,
      operatingResult,
    };
  }

  // ================= 2. EXPENSES =================

  async listExpenses(
    auth: AuthContext,
    options?: { branchId?: string; startDate?: string; endDate?: string }
  ) {
    const tenantId = auth.tenantId!;
    const conds = [eq(operationalExpenses.tenantId, tenantId)];

    if (options?.branchId) {
      conds.push(
        eq(operationalExpenses.branchId, await this.resolveAuthorizedBranch(auth, options.branchId))
      );
    }

    const startDt = parseDateFilter(options?.startDate);
    const endDt = parseDateFilter(options?.endDate);
    if (startDt) conds.push(gte(operationalExpenses.expenseDate, startDt));
    if (endDt) conds.push(lte(operationalExpenses.expenseDate, endDt));

    const rows = await db
      .select({
        expense: operationalExpenses,
        branchName: branches.name,
        submittedBy: sql<string | null>`${users.firstName} || ' ' || ${users.lastName}`,
      })
      .from(operationalExpenses)
      .innerJoin(
        branches,
        and(eq(operationalExpenses.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .leftJoin(users, eq(operationalExpenses.submittedByUserId, users.id))
      .where(and(...conds))
      .orderBy(desc(operationalExpenses.expenseDate))
      .limit(100);

    return rows.map(({ expense, branchName, submittedBy }) => ({
      ...expense,
      branchName,
      submittedBy,
      amount: expense.amountCents / 100,
    }));
  }

  async createExpense(
    auth: AuthContext,
    input: z.infer<typeof createExpenseSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [created] = await db
      .insert(operationalExpenses)
      .values({
        tenantId,
        branchId,
        category: input.category,
        description: input.description,
        payee: input.payee ?? null,
        amountCents: toCents(input.amount),
        paymentMethod: input.paymentMethod,
        referenceNumber: input.referenceNumber ?? null,
        expenseDate: input.expenseDate ? new Date(input.expenseDate) : new Date(),
        status: "pending_approval",
        submittedByUserId: auth.userId,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "finance.expense_submitted",
      resourceType: "operational_expense",
      resourceId: created.id,
      ipAddress,
      afterValues: { category: created.category, amountCents: created.amountCents },
    });

    return { ...created, amount: created.amountCents / 100 };
  }

  async updateExpenseStatus(
    auth: AuthContext,
    expenseId: string,
    input: z.infer<typeof updateExpenseStatusSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(operationalExpenses)
      .where(and(eq(operationalExpenses.tenantId, tenantId), eq(operationalExpenses.id, expenseId)))
      .limit(1);

    if (!existing) throw new NotFoundError("Expense record not found");

    const [updated] = await db
      .update(operationalExpenses)
      .set({
        status: input.status,
        approvedByUserId: auth.userId,
        paidAt: input.status === "paid" ? new Date() : existing.paidAt,
      })
      .where(eq(operationalExpenses.id, existing.id))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: `finance.expense_${input.status}`,
      resourceType: "operational_expense",
      resourceId: existing.id,
      ipAddress,
      beforeValues: { status: existing.status },
      afterValues: { status: updated.status },
    });

    return { ...updated, amount: updated.amountCents / 100 };
  }

  // ================= 3. CASH REGISTERS & SHIFT RECONCILIATION =================

  async listRegisters(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(cashRegisters.tenantId, tenantId), eq(cashRegisters.isActive, true)];
    if (branchId) {
      conds.push(eq(cashRegisters.branchId, await this.resolveAuthorizedBranch(auth, branchId)));
    }
    return db.select().from(cashRegisters).where(and(...conds)).orderBy(cashRegisters.name);
  }

  async createRegister(
    auth: AuthContext,
    input: z.infer<typeof createRegisterSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);
    const code = input.code.toUpperCase();

    const [dup] = await db
      .select({ id: cashRegisters.id })
      .from(cashRegisters)
      .where(and(eq(cashRegisters.tenantId, tenantId), eq(cashRegisters.code, code)))
      .limit(1);
    if (dup) throw new ConflictError(`Register code "${code}" already exists`);

    const [created] = await db
      .insert(cashRegisters)
      .values({ tenantId, branchId, name: input.name, code, isActive: true })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "finance.register_created",
      resourceType: "cash_register",
      resourceId: created.id,
      ipAddress,
      afterValues: { name: created.name, code: created.code },
    });

    return created;
  }

  async listShifts(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(cashShifts.tenantId, tenantId)];
    if (branchId) {
      conds.push(eq(cashShifts.branchId, await this.resolveAuthorizedBranch(auth, branchId)));
    }

    const rows = await db
      .select({
        shift: cashShifts,
        registerName: cashRegisters.name,
        registerCode: cashRegisters.code,
        cashierName: sql<string>`${users.firstName} || ' ' || ${users.lastName}`,
      })
      .from(cashShifts)
      .innerJoin(
        cashRegisters,
        and(eq(cashShifts.registerId, cashRegisters.id), eq(cashRegisters.tenantId, tenantId))
      )
      .innerJoin(users, eq(cashShifts.cashierId, users.id))
      .where(and(...conds))
      .orderBy(desc(cashShifts.openedAt))
      .limit(50);

    return rows.map(({ shift, registerName, registerCode, cashierName }) => ({
      ...shift,
      registerName,
      registerCode,
      cashierName,
      openingFloat: shift.openingFloatCents / 100,
      cashSales: shift.cashSalesCents / 100,
      cashInflows: shift.cashInflowsCents / 100,
      cashRefunds: shift.cashRefundsCents / 100,
      cashOutflows: shift.cashOutflowsCents / 100,
      expectedCash: shift.expectedCashCents / 100,
      actualCash: shift.actualCashCents !== null ? shift.actualCashCents / 100 : null,
      variance: shift.varianceCents !== null ? shift.varianceCents / 100 : null,
    }));
  }

  async openShift(auth: AuthContext, input: z.infer<typeof openShiftSchema>, ipAddress?: string) {
    const tenantId = auth.tenantId!;
    const [register] = await db
      .select()
      .from(cashRegisters)
      .where(and(eq(cashRegisters.tenantId, tenantId), eq(cashRegisters.id, input.registerId)))
      .limit(1);
    if (!register) throw new NotFoundError("Cash register not found");

    const [openExisting] = await db
      .select({ id: cashShifts.id })
      .from(cashShifts)
      .where(
        and(
          eq(cashShifts.tenantId, tenantId),
          eq(cashShifts.registerId, register.id),
          eq(cashShifts.status, "open")
        )
      )
      .limit(1);
    if (openExisting) throw new ConflictError("This cash register already has an open shift");

    const openingFloatCents = toCents(input.openingFloat);
    const [shift] = await db
      .insert(cashShifts)
      .values({
        tenantId,
        branchId: register.branchId,
        registerId: register.id,
        cashierId: auth.userId,
        status: "open",
        openingFloatCents,
        expectedCashCents: openingFloatCents,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: register.branchId,
      userId: auth.userId,
      action: "finance.shift_opened",
      resourceType: "cash_shift",
      resourceId: shift.id,
      ipAddress,
      afterValues: { registerId: register.id, openingFloatCents },
    });

    return shift;
  }

  async recordCashMovement(
    auth: AuthContext,
    shiftId: string,
    input: z.infer<typeof recordCashMovementSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const amountCents = toCents(input.amount);

    return db.transaction(async (tx) => {
      const [shift] = await tx
        .select()
        .from(cashShifts)
        .where(and(eq(cashShifts.tenantId, tenantId), eq(cashShifts.id, shiftId)))
        .limit(1);
      if (!shift) throw new NotFoundError("Shift not found");
      if (shift.status !== "open") {
        throw new BadRequestError("Cannot record cash movement on a closed shift");
      }

      const [movement] = await tx
        .insert(cashShiftMovements)
        .values({
          tenantId,
          shiftId: shift.id,
          movementType: input.movementType,
          amountCents,
          reason: input.reason,
          recordedByUserId: auth.userId,
        })
        .returning();

      const nextIn = shift.cashInflowsCents + (input.movementType === "cash_in" ? amountCents : 0);
      const nextOut =
        shift.cashOutflowsCents + (input.movementType === "cash_out" ? amountCents : 0);

      await tx
        .update(cashShifts)
        .set({ cashInflowsCents: nextIn, cashOutflowsCents: nextOut })
        .where(eq(cashShifts.id, shift.id));

      await recordAuditLog(
        {
          tenantId,
          branchId: shift.branchId,
          userId: auth.userId,
          action: `finance.shift_${input.movementType}`,
          resourceType: "cash_shift_movement",
          resourceId: movement.id,
          ipAddress,
          afterValues: { shiftId: shift.id, amountCents, reason: input.reason },
        },
        tx
      );

      return movement;
    });
  }

  /**
   * Expected Cash = Opening Float + Cash Sales + Cash Inflows - Cash Refunds - Authorized Cash Outflows
   */
  async closeShift(
    auth: AuthContext,
    shiftId: string,
    input: z.infer<typeof closeShiftSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const actualCashCents = toCents(input.actualCash);

    return db.transaction(async (tx) => {
      const [shift] = await tx
        .select()
        .from(cashShifts)
        .where(and(eq(cashShifts.tenantId, tenantId), eq(cashShifts.id, shiftId)))
        .limit(1);
      if (!shift) throw new NotFoundError("Shift not found");
      if (shift.status !== "open") throw new BadRequestError("Shift is already closed");

      const [[cashSalesRow], [cashRefundRow]] = await Promise.all([
        tx
          .select({
            total: sql<number>`COALESCE(SUM(${payments.amountCents}), 0)::int`,
          })
          .from(payments)
          .where(
            and(
              eq(payments.tenantId, tenantId),
              eq(payments.branchId, shift.branchId),
              eq(payments.method, "cash"),
              eq(payments.status, "confirmed"),
              gte(payments.confirmedAt, shift.openedAt)
            )
          ),
        tx
          .select({
            total: sql<number>`COALESCE(SUM(${posRefunds.amountCents}), 0)::int`,
          })
          .from(posRefunds)
          .where(
            and(
              eq(posRefunds.tenantId, tenantId),
              eq(posRefunds.branchId, shift.branchId),
              eq(posRefunds.refundMethod, "cash"),
              eq(posRefunds.status, "processed"),
              gte(posRefunds.processedAt, shift.openedAt)
            )
          ),
      ]);

      const cashSalesCents = cashSalesRow?.total ?? 0;
      const cashRefundsCents = cashRefundRow?.total ?? 0;
      const expectedCashCents =
        shift.openingFloatCents +
        cashSalesCents +
        shift.cashInflowsCents -
        cashRefundsCents -
        shift.cashOutflowsCents;
      const varianceCents = actualCashCents - expectedCashCents;

      const [closed] = await tx
        .update(cashShifts)
        .set({
          status: "reconciled",
          cashSalesCents,
          cashRefundsCents,
          expectedCashCents,
          actualCashCents,
          varianceCents,
          varianceReason: input.varianceReason ?? null,
          closedAt: new Date(),
          approvedByUserId: auth.userId,
        })
        .where(eq(cashShifts.id, shift.id))
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: shift.branchId,
          userId: auth.userId,
          action: "finance.shift_reconciled",
          resourceType: "cash_shift",
          resourceId: shift.id,
          ipAddress,
          afterValues: { expectedCashCents, actualCashCents, varianceCents },
        },
        tx
      );

      return {
        ...closed,
        expectedCash: expectedCashCents / 100,
        actualCash: actualCashCents / 100,
        variance: varianceCents / 100,
      };
    });
  }
}

export const financeService = new FinanceService();