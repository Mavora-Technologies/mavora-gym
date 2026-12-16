import { and, eq, gte, lte, inArray, sql, desc, lt } from "drizzle-orm";
import { db } from "../../db";
import {
  branches,
  members,
  membershipPlans,
  memberships,
  attendanceRecords,
  trainers,
  fitnessClasses,
  products,
  inventoryBalances,
  sales,
  payments,
  refunds,
  expenses,
  auditLogs,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ForbiddenError } from "../../utils/errors";

export type DatePreset =
  | "today"
  | "yesterday"
  | "past_7_days"
  | "past_30_days"
  | "this_week"
  | "last_week"
  | "this_month"
  | "last_month"
  | "this_quarter"
  | "this_year"
  | "custom";

export interface DashboardFilterParams {
  preset: DatePreset;
  fromDate?: string;
  toDate?: string;
  branchId?: string;
  revenueCategory?: string;
  paymentMethod?: string;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

export function resolveDateBounds(
  preset: DatePreset,
  customFrom?: string,
  customTo?: string
): { start: Date; end: Date; prevStart: Date; prevEnd: Date } {
  const now = new Date();
  let start: Date;
  let end: Date;

  switch (preset) {
    case "today": {
      start = startOfDay(now);
      end = endOfDay(now);
      break;
    }
    case "yesterday": {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      start = startOfDay(y);
      end = endOfDay(y);
      break;
    }
    case "past_7_days": {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      start = startOfDay(s);
      end = endOfDay(now);
      break;
    }
    case "past_30_days": {
      const s = new Date(now);
      s.setDate(s.getDate() - 29);
      start = startOfDay(s);
      end = endOfDay(now);
      break;
    }
    case "this_week": {
      const day = now.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;
      const monday = new Date(now);
      monday.setDate(now.getDate() - diffToMonday);
      start = startOfDay(monday);
      end = endOfDay(now);
      break;
    }
    case "last_week": {
      const day = now.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;
      const thisMonday = new Date(now);
      thisMonday.setDate(now.getDate() - diffToMonday);
      const lastMonday = new Date(thisMonday);
      lastMonday.setDate(thisMonday.getDate() - 7);
      const lastSunday = new Date(thisMonday);
      lastSunday.setDate(thisMonday.getDate() - 1);
      start = startOfDay(lastMonday);
      end = endOfDay(lastSunday);
      break;
    }
    case "this_month": {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      end = endOfDay(now);
      break;
    }
    case "last_month": {
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      break;
    }
    case "this_quarter": {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      start = new Date(now.getFullYear(), qMonth, 1, 0, 0, 0, 0);
      end = endOfDay(now);
      break;
    }
    case "this_year": {
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      end = endOfDay(now);
      break;
    }
    case "custom": {
      if (!customFrom || !customTo) {
        throw new BadRequestError("fromDate and toDate are required for custom date range");
      }
      start = startOfDay(new Date(customFrom));
      end = endOfDay(new Date(customTo));
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
        throw new BadRequestError("Invalid custom date range");
      }
      break;
    }
  }

  const durationMs = Math.max(1000, end.getTime() - start.getTime() + 1);
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs + 1);

  return { start, end, prevStart, prevEnd };
}

function calcGrowthPercent(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export class DashboardService {
  async getOverview(auth: AuthContext, params: DashboardFilterParams) {
    const tenantId = auth.tenantId!;
    const isOwner = auth.roleSlugs.includes("gym_owner");

    // Resolve strict server-side branch scope AND verify tenant ownership
    let scopedBranchIds: string[] | null = null;
    const requestedBranchId = params.branchId || auth.activeBranchId || undefined;

    if (requestedBranchId) {
      if (isOwner) {
        const [ownedBranch] = await db
          .select({ id: branches.id })
          .from(branches)
          .where(and(eq(branches.tenantId, tenantId), eq(branches.id, requestedBranchId)))
          .limit(1);
        if (!ownedBranch) {
          throw new ForbiddenError("You are not authorized to view metrics for this branch");
        }
      } else if (!auth.allowedBranchIds.includes(requestedBranchId)) {
        throw new ForbiddenError("You are not authorized to view metrics for this branch");
      }
      scopedBranchIds = [requestedBranchId];
    } else if (!isOwner) {
      scopedBranchIds = auth.allowedBranchIds;
    }

    const { start, end, prevStart, prevEnd } = resolveDateBounds(
      params.preset,
      params.fromDate,
      params.toDate
    );

    const now = new Date();
    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const branchCond = (col: Parameters<typeof inArray>[0]) =>
      scopedBranchIds !== null
        ? scopedBranchIds.length > 0
          ? inArray(col, scopedBranchIds)
          : sql`1 = 0`
        : undefined;

    const memberStatusRows = await db
      .select({
        status: members.status,
        count: sql<number>`count(*)::int`,
      })
      .from(members)
      .where(and(eq(members.tenantId, tenantId), branchCond(members.branchId)))
      .groupBy(members.status);

    const memberCounts = new Map(memberStatusRows.map((r) => [r.status, r.count]));
    const totalRegisteredMembers = memberStatusRows
      .filter((r) => r.status !== "archived")
      .reduce((acc, r) => acc + r.count, 0);
    const activeMembers = memberCounts.get("active") ?? 0;
    const expiredMemberships = memberCounts.get("expired") ?? 0;
    const frozenMemberships = memberCounts.get("frozen") ?? 0;

    const [[newRegCurr], [newRegPrev]] = await Promise.all([
 db
        .select({ count: sql<number>`count(*)::int` })
        .from(payments)
        .where(
          and(
            eq(payments.tenantId, tenantId),
            branchCond(payments.branchId),
            eq(payments.status, "failed"),
            gte(payments.createdAt, start),
            lte(payments.createdAt, end)
          )
        ),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(sales)
        .where(
          and(
            eq(sales.tenantId, tenantId),
            branchCond(sales.branchId),
            inArray(sales.status, ["pending", "partial"])
          )
        ),
    ]);

    const [[attPeriodCurr], [attPeriodPrev], [attToday], [occupancyRow]] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.tenantId, tenantId),
            branchCond(attendanceRecords.branchId),
            gte(attendanceRecords.checkedInAt, start),
            lte(attendanceRecords.checkedInAt, end)
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.tenantId, tenantId),
            branchCond(attendanceRecords.branchId),
            gte(attendanceRecords.checkedInAt, prevStart),
            lte(attendanceRecords.checkedInAt, prevEnd)
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.tenantId, tenantId),
            branchCond(attendanceRecords.branchId),
            gte(attendanceRecords.checkedInAt, todayStart),
            lte(attendanceRecords.checkedInAt, todayEnd)
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.tenantId, tenantId),
            branchCond(attendanceRecords.branchId),
            gte(attendanceRecords.checkedInAt, todayStart),
            sql`${attendanceRecords.checkedOutAt} IS NULL`
          )
        ),
    ]);

    const paymentMethodCond = params.paymentMethod
      ? eq(payments.method, params.paymentMethod as "mpesa" | "cash" | "card" | "bank_transfer")
      : undefined;

    const [[revPeriodCurr], [revPeriodPrev], [revToday], [revMonth], [revPrevMonth]] =
      await Promise.all([
        db
          .select({ total: sql<number>`COALESCE(SUM(${payments.amountCents}), 0)::bigint` })
          .from(payments)
          .where(
            and(
              eq(payments.tenantId, tenantId),
              branchCond(payments.branchId),
              eq(payments.status, "confirmed"),
              paymentMethodCond,
              gte(payments.confirmedAt, start),
              lte(payments.confirmedAt, end)
            )
          ),
        db
          .select({ total: sql<number>`COALESCE(SUM(${payments.amountCents}), 0)::bigint` })
          .from(payments)
          .where(
            and(
              eq(payments.tenantId, tenantId),
              branchCond(payments.branchId),
              eq(payments.status, "confirmed"),
              paymentMethodCond,
              gte(payments.confirmedAt, prevStart),
              lte(payments.confirmedAt, prevEnd)
            )
          ),
        db
          .select({ total: sql<number>`COALESCE(SUM(${payments.amountCents}), 0)::bigint` })
          .from(payments)
          .where(
            and(
              eq(payments.tenantId, tenantId),
              branchCond(payments.branchId),
              eq(payments.status, "confirmed"),
              gte(payments.confirmedAt, todayStart),
              lte(payments.confirmedAt, todayEnd)
            )
          ),
        db
          .select({ total: sql<number>`COALESCE(SUM(${payments.amountCents}), 0)::bigint` })
          .from(payments)
          .where(
            and(
              eq(payments.tenantId, tenantId),
              branchCond(payments.branchId),
              eq(payments.status, "confirmed"),
              gte(payments.confirmedAt, monthStart),
              lte(payments.confirmedAt, todayEnd)
            )
          ),
        db
          .select({ total: sql<number>`COALESCE(SUM(${payments.amountCents}), 0)::bigint` })
          .from(payments)
          .where(
            and(
              eq(payments.tenantId, tenantId),
              branchCond(payments.branchId),
              eq(payments.status, "confirmed"),
              gte(payments.confirmedAt, prevMonthStart),
              lte(payments.confirmedAt, prevMonthEnd)
            )
          ),
      ]);

    const [[outstandingRow], [refundsPeriodRow], [expensesPeriodRow]] = await Promise.all([
      db
        .select({ total: sql<number>`COALESCE(SUM(${sales.balanceDueCents}), 0)::bigint` })
        .from(sales)
        .where(
          and(
            eq(sales.tenantId, tenantId),
            branchCond(sales.branchId),
            inArray(sales.status, ["pending", "partial"])
          )
        ),
      db
        .select({ total: sql<number>`COALESCE(SUM(${refunds.amountCents}), 0)::bigint` })
        .from(refunds)
        .where(
          and(
            eq(refunds.tenantId, tenantId),
            branchCond(refunds.branchId),
            gte(refunds.refundedAt, start),
            lte(refunds.refundedAt, end)
          )
        ),
      db
        .select({ total: sql<number>`COALESCE(SUM(${expenses.amountCents}), 0)::bigint` })
        .from(expenses)
        .where(
          and(
            eq(expenses.tenantId, tenantId),
            branchCond(expenses.branchId),
            eq(expenses.approvalStatus, "approved"),
            gte(expenses.incurredAt, start),
            lte(expenses.incurredAt, end)
          )
        ),
    ]);

    const salesByCategoryRows = await db
      .select({
        category: sales.revenueCategory,
        grossCents: sql<number>`COALESCE(SUM(${sales.subtotalCents}), 0)::bigint`,
        netCents: sql<number>`COALESCE(SUM(${sales.totalCents} - ${sales.taxCents}), 0)::bigint`,
        collectedCents: sql<number>`COALESCE(SUM(${sales.paidCents}), 0)::bigint`,
      })
      .from(sales)
      .where(
        and(
          eq(sales.tenantId, tenantId),
          branchCond(sales.branchId),
          inArray(sales.status, ["paid", "partial"]),
          gte(sales.soldAt, start),
          lte(sales.soldAt, end)
        )
      )
      .groupBy(sales.revenueCategory);

    const [[expiring7Row], [expiring30Row], [trainersRow], [classesTodayRow]] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(memberships)
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            branchCond(memberships.branchId),
            eq(memberships.status, "active"),
            gte(memberships.endDate, now),
            lte(memberships.endDate, in7Days)
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(memberships)
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            branchCond(memberships.branchId),
            eq(memberships.status, "active"),
            gte(memberships.endDate, now),
            lte(memberships.endDate, in30Days)
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(trainers)
        .where(
          and(
            eq(trainers.tenantId, tenantId),
            branchCond(trainers.branchId),
            eq(trainers.status, "active")
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(fitnessClasses)
        .where(
          and(
            eq(fitnessClasses.tenantId, tenantId),
            branchCond(fitnessClasses.branchId),
            gte(fitnessClasses.scheduledStart, todayStart),
            lte(fitnessClasses.scheduledStart, todayEnd)
          )
        ),
    ]);

    const [
      revenueTrendRows,
      registrationTrendRows,
      attendanceTrendRows,
      hourlyAttendanceRows,
      planDistributionRows,
      paymentMethodRows,
      branchPerfRows,
      lowStockRow,
      recentActivityRows,
    ] = await Promise.all([
      db
        .select({
          date: sql<string>`TO_CHAR(DATE_TRUNC('day', ${payments.confirmedAt}), 'YYYY-MM-DD')`,
          amountCents: sql<number>`COALESCE(SUM(${payments.amountCents}), 0)::bigint`,
        })
        .from(payments)
        .where(
          and(
            eq(payments.tenantId, tenantId),
            branchCond(payments.branchId),
            eq(payments.status, "confirmed"),
            paymentMethodCond,
            gte(payments.confirmedAt, start),
            lte(payments.confirmedAt, end)
          )
        )
        .groupBy(sql`DATE_TRUNC('day', ${payments.confirmedAt})`)
        .orderBy(sql`DATE_TRUNC('day', ${payments.confirmedAt})`),

      db
        .select({
          date: sql<string>`TO_CHAR(DATE_TRUNC('day', ${members.registeredAt}), 'YYYY-MM-DD')`,
          count: sql<number>`count(*)::int`,
        })
        .from(members)
        .where(
          and(
            eq(members.tenantId, tenantId),
            branchCond(members.branchId),
            gte(members.registeredAt, start),
            lte(members.registeredAt, end)
          )
        )
        .groupBy(sql`DATE_TRUNC('day', ${members.registeredAt})`)
        .orderBy(sql`DATE_TRUNC('day', ${members.registeredAt})`),

      db
        .select({
          date: sql<string>`TO_CHAR(DATE_TRUNC('day', ${attendanceRecords.checkedInAt}), 'YYYY-MM-DD')`,
          count: sql<number>`count(*)::int`,
        })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.tenantId, tenantId),
            branchCond(attendanceRecords.branchId),
            gte(attendanceRecords.checkedInAt, start),
            lte(attendanceRecords.checkedInAt, end)
          )
        )
        .groupBy(sql`DATE_TRUNC('day', ${attendanceRecords.checkedInAt})`)
        .orderBy(sql`DATE_TRUNC('day', ${attendanceRecords.checkedInAt})`),

      db
        .select({
          hour: sql<number>`EXTRACT(HOUR FROM ${attendanceRecords.checkedInAt})::int`,
          count: sql<number>`count(*)::int`,
        })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.tenantId, tenantId),
            branchCond(attendanceRecords.branchId),
            gte(attendanceRecords.checkedInAt, start),
            lte(attendanceRecords.checkedInAt, end)
          )
        )
        .groupBy(sql`EXTRACT(HOUR FROM ${attendanceRecords.checkedInAt})`)
        .orderBy(sql`EXTRACT(HOUR FROM ${attendanceRecords.checkedInAt})`),

      db
        .select({
          planName: membershipPlans.name,
          activeCount: sql<number>`count(*)::int`,
        })
        .from(memberships)
        .innerJoin(
          membershipPlans,
          and(
            eq(memberships.planId, membershipPlans.id),
            eq(membershipPlans.tenantId, tenantId)
          )
        )
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            branchCond(memberships.branchId),
            eq(memberships.status, "active")
          )
        )
        .groupBy(membershipPlans.name),

      db
        .select({
          method: payments.method,
          amountCents: sql<number>`COALESCE(SUM(${payments.amountCents}), 0)::bigint`,
          transactions: sql<number>`count(*)::int`,
        })
        .from(payments)
        .where(
          and(
            eq(payments.tenantId, tenantId),
            branchCond(payments.branchId),
            eq(payments.status, "confirmed"),
            gte(payments.confirmedAt, start),
            lte(payments.confirmedAt, end)
          )
        )
        .groupBy(payments.method),

      db
        .select({
          branchId: branches.id,
          branchName: branches.name,
          branchCode: branches.code,
          revenueCents: sql<number>`COALESCE(SUM(${payments.amountCents}), 0)::bigint`,
        })
        .from(branches)
        .leftJoin(
          payments,
          and(
            eq(payments.branchId, branches.id),
            eq(payments.tenantId, tenantId),
            eq(payments.status, "confirmed"),
            gte(payments.confirmedAt, start),
            lte(payments.confirmedAt, end)
          )
        )
        .where(and(eq(branches.tenantId, tenantId), branchCond(branches.id)))
        .groupBy(branches.id, branches.name, branches.code),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(inventoryBalances)
        .innerJoin(
          products,
          and(
            eq(inventoryBalances.productId, products.id),
            eq(products.tenantId, tenantId)
          )
        )
        .where(
          and(
            eq(inventoryBalances.tenantId, tenantId),
            branchCond(inventoryBalances.branchId),
            lt(inventoryBalances.quantityOnHand, products.reorderThreshold)
          )
        ),

      db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          resourceType: auditLogs.resourceType,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .where(and(eq(auditLogs.tenantId, tenantId), branchCond(auditLogs.branchId)))
        .orderBy(desc(auditLogs.createdAt))
        .limit(6),
    ]);

    const periodRevenueCents = Number(revPeriodCurr?.total ?? 0);
    const prevPeriodRevenueCents = Number(revPeriodPrev?.total ?? 0);
    const todayRevenueCents = Number(revToday?.total ?? 0);
    const monthRevenueCents = Number(revMonth?.total ?? 0);
    const prevMonthRevenueCents = Number(revPrevMonth?.total ?? 0);
    const refundsCents = Number(refundsPeriodRow?.total ?? 0);
    const expensesCents = Number(expensesPeriodRow?.total ?? 0);
    const outstandingCents = Number(outstandingRow?.total ?? 0);

    const grossSalesCents = salesByCategoryRows.reduce(
      (sum, r) => sum + Number(r.grossCents),
      0
    );
    const netSalesCents = salesByCategoryRows.reduce(
      (sum, r) => sum + Number(r.netCents),
      0
    );

    return {
      period: {
        preset: params.preset,
        start: start.toISOString(),
        end: end.toISOString(),
        prevStart: prevStart.toISOString(),
        prevEnd: prevEnd.toISOString(),
      },
      kpis: {
        totalRegisteredMembers: { value: totalRegisteredMembers, changePercent: null },
        activeMembers: { value: activeMembers, changePercent: null },
        expiredMemberships: { value: expiredMemberships, changePercent: null },
        frozenMemberships: { value: frozenMemberships, changePercent: null },
        newRegistrations: {
          value: newRegCurr?.count ?? 0,
          previous: newRegPrev?.count ?? 0,
          changePercent: calcGrowthPercent(newRegCurr?.count ?? 0, newRegPrev?.count ?? 0),
        },
        periodAttendance: {
          value: attPeriodCurr?.count ?? 0,
          previous: attPeriodPrev?.count ?? 0,
          changePercent: calcGrowthPercent(
            attPeriodCurr?.count ?? 0,
            attPeriodPrev?.count ?? 0
          ),
        },
        todayAttendance: { value: attToday?.count ?? 0, changePercent: null },
        periodRevenue: {
          value: periodRevenueCents / 100,
          previous: prevPeriodRevenueCents / 100,
          changePercent: calcGrowthPercent(periodRevenueCents, prevPeriodRevenueCents),
        },
        todayRevenue: { value: todayRevenueCents / 100, changePercent: null },
        monthlyRevenue: {
          value: monthRevenueCents / 100,
          previous: prevMonthRevenueCents / 100,
          changePercent: calcGrowthPercent(monthRevenueCents, prevMonthRevenueCents),
        },
        outstandingPayments: { value: outstandingCents / 100, changePercent: null },
        membershipsExpiringSoon: {
          within7Days: expiring7Row?.count ?? 0,
          within30Days: expiring30Row?.count ?? 0,
        },
        totalTrainers: { value: trainersRow?.count ?? 0, changePercent: null },
        todaysScheduledClasses: { value: classesTodayRow?.count ?? 0, changePercent: null },
      },
      financialOverview: {
        grossSales: grossSalesCents / 100,
        netRecognizedRevenue: netSalesCents / 100,
        cashCollected: periodRevenueCents / 100,
        refunds: refundsCents / 100,
        expenses: expensesCents / 100,
        outstandingBalances: outstandingCents / 100,
        byCategory: salesByCategoryRows.map((r) => ({
          category: r.category,
          gross: Number(r.grossCents) / 100,
          net: Number(r.netCents) / 100,
          collected: Number(r.collectedCents) / 100,
        })),
      },
      operationalOverview: {
        currentGymOccupancy: occupancyRow?.count ?? 0,
        lowStockProductsCount: lowStockRow[0]?.count ?? 0,
        recentActivities: recentActivityRows,
      },
      charts: {
        revenueTrend: revenueTrendRows.map((r) => ({
          date: r.date,
          revenue: Number(r.amountCents) / 100,
        })),
        registrationTrend: registrationTrendRows,
        attendanceTrend: attendanceTrendRows,
        attendanceByHour: hourlyAttendanceRows.map((r) => ({
          hour: `${String(r.hour).padStart(2, "0")}:00`,
          checkIns: r.count,
        })),
        membershipStatusDistribution: [
          { status: "Active", count: activeMembers },
          { status: "Expired", count: expiredMemberships },
          { status: "Frozen", count: frozenMemberships },
          { status: "Pending", count: memberCounts.get("pending") ?? 0 },
          { status: "Cancelled", count: memberCounts.get("cancelled") ?? 0 },
        ],
        membershipPlanDistribution: planDistributionRows,
        paymentMethodDistribution: paymentMethodRows.map((r) => ({
          method: r.method.toUpperCase(),
          amount: Number(r.amountCents) / 100,
          transactions: r.transactions,
        })),
        branchPerformance: branchPerfRows.map((r) => ({
          branchId: r.branchId,
          branchName: r.branchName,
          branchCode: r.branchCode,
          revenue: Number(r.revenueCents) / 100,
        })),
      },
    };
  }
}

export const dashboardService = new DashboardService();
