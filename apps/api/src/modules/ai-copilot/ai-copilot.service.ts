import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "../../db";
import * as schema from "../../db/schema";
import {
  aiRequests,
  branches,
  members,
  attendanceRecords,
  sales,
  products,
  gymEquipment,
  equipmentMaintenanceLogs,
  posRefunds,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { ForbiddenError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { CopilotQueryInput } from "./ai-copilot.validation";

const RESTRICTED_ACTION_PATTERN =
  /\b(approve refund|refund approval|change price|modify price|activate unpaid|grant access|override access|change permission|role permission|commission rate|approve po|purchase order approval|delete member)\b/i;

export class AiCopilotService {
  private async resolveAuthorizedBranch(
    auth: AuthContext,
    branchId?: string
  ): Promise<string | undefined> {
    if (!branchId) return undefined;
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

  async ask(auth: AuthContext, input: CopilotQueryInput, ipAddress?: string) {
    const startedAt = Date.now();
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);
    const windowStart = new Date(Date.now() - input.daysWindow * 24 * 60 * 60 * 1000);
    const sevenDaysAhead = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const now = new Date();

    const saleConds = [eq(sales.tenantId, tenantId), gte(sales.soldAt, windowStart)];
    if (branchId) saleConds.push(eq(sales.branchId, branchId));

    const [revenueAgg] = await db
      .select({
        grossCents: sql<number>`COALESCE(SUM(${sales.totalCents}), 0)::int`,
        paidCents: sql<number>`COALESCE(SUM(${sales.paidCents}), 0)::int`,
        balanceCents: sql<number>`COALESCE(SUM(${sales.balanceDueCents}), 0)::int`,
        txCount: sql<number>`COUNT(*)::int`,
      })
      .from(sales)
      .where(and(...saleConds));

    const memberConds = [eq(members.tenantId, tenantId)];
    if (branchId) memberConds.push(eq(members.branchId, branchId));
    const memberRows = await db
      .select()
      .from(members)
      .where(and(...memberConds));

    const totalMembers = memberRows.length;
    const activeSubs = memberRows.filter((m: any) => {
      const st = String(m.subscriptionStatus || m.membershipStatus || m.status || "").toLowerCase();
      const exp = m.subscriptionEndDate || m.membershipExpiryDate || m.expiresAt;
      return st === "active" && (!exp || new Date(exp) >= now);
    }).length;

    const expiringSoon = memberRows.filter((m: any) => {
      const st = String(m.subscriptionStatus || m.membershipStatus || m.status || "").toLowerCase();
      const exp = m.subscriptionEndDate || m.membershipExpiryDate || m.expiresAt;
      if (!exp) return false;
      const dt = new Date(exp);
      return st === "active" && dt >= now && dt <= sevenDaysAhead;
    }).length;

    const expiredSubs = memberRows.filter((m: any) => {
      const st = String(m.subscriptionStatus || m.membershipStatus || "").toLowerCase();
      const exp = m.subscriptionEndDate || m.membershipExpiryDate || m.expiresAt;
      return st === "expired" || (exp && new Date(exp) < now);
    }).length;

    const attConds = [eq(attendanceRecords.tenantId, tenantId)];
    if (branchId) attConds.push(eq(attendanceRecords.branchId, branchId));
    const attRows = await db
      .select()
      .from(attendanceRecords)
      .where(and(...attConds));

    const recentCheckIns = attRows.filter((a: any) => {
      const ts = a.checkedInAt || a.entryAt || a.timestamp;
      return ts && new Date(ts) >= windowStart;
    }).length;

    const currentlyInside = attRows.filter((a: any) => {
      const hasCheckIn = Boolean(a.checkedInAt || a.entryAt);
      const hasCheckOut = Boolean(a.checkedOutAt || a.exitAt);
      return hasCheckIn && !hasCheckOut;
    }).length;

    const prodRows = await db
      .select()
      .from(products)
      .where(eq(products.tenantId, tenantId));

    const lowStockItems = prodRows
      .map((p: any) => ({
        name: String(p.name || "Item"),
        stock: Number(p.currentStock ?? p.stockOnHand ?? p.quantity ?? 0),
        reorder: Number(p.reorderLevel ?? p.minStockLevel ?? 5),
      }))
      .filter((p) => p.stock <= p.reorder);

    const maintRows = await db
      .select()
      .from(equipmentMaintenanceLogs)
      .where(eq(equipmentMaintenanceLogs.tenantId, tenantId));

    const eqConds = [eq(gymEquipment.tenantId, tenantId)];
    if (branchId) eqConds.push(eq(gymEquipment.branchId, branchId));
    const [eqAgg] = await db
      .select({ totalAssets: sql<number>`COUNT(*)::int` })
      .from(gymEquipment)
      .where(and(...eqConds));

    const [refundAgg] = await db
      .select({
        pendingRefundCents: sql<number>`COALESCE(SUM(${posRefunds.amountCents}), 0)::int`,
        pendingCount: sql<number>`COUNT(*)::int`,
      })
      .from(posRefunds)
      .where(
        and(eq(posRefunds.tenantId, tenantId), eq(posRefunds.status, "pending_approval"))
      );

    const grossRev = (revenueAgg?.grossCents ?? 0) / 100;
    const cashCollected = (revenueAgg?.paidCents ?? 0) / 100;
    const outstandingBalance = (revenueAgg?.balanceCents ?? 0) / 100;
    const maintenanceSpend =
      maintRows.reduce(
        (s, r: any) => s + Number(r.costCents ?? Number(r.cost || 0) * 100),
        0
      ) / 100;

    const qLower = input.question.toLowerCase();
    let intent = "executive_summary";
    if (qLower.includes("revenue") || qLower.includes("sales") || qLower.includes("forecast")) {
      intent = "revenue_intelligence";
    } else if (
      qLower.includes("member") ||
      qLower.includes("expir") ||
      qLower.includes("retention") ||
      qLower.includes("churn")
    ) {
      intent = "membership_retention";
    } else if (
      qLower.includes("attend") ||
      qLower.includes("check-in") ||
      qLower.includes("inside") ||
      qLower.includes("hour")
    ) {
      intent = "attendance_occupancy";
    } else if (
      qLower.includes("stock") ||
      qLower.includes("inventory") ||
      qLower.includes("restock") ||
      qLower.includes("equipment") ||
      qLower.includes("maintenance")
    ) {
      intent = "inventory_equipment";
    }

    const recommendations: string[] = [];
    if (expiringSoon > 0) {
      recommendations.push(
        `Follow up with ${expiringSoon} active member(s) expiring within 7 days to drive renewals.`
      );
    }
    if (outstandingBalance > 0) {
      recommendations.push(
        `Review ${outstandingBalance.toLocaleString()} in uncollected POS/subscription balances before issuing extensions.`
      );
    }
    if (lowStockItems.length > 0) {
      recommendations.push(
        `Prepare a purchase request for ${lowStockItems.length} low-stock retail item(s): ${lowStockItems
          .slice(0, 4)
          .map((i) => `${i.name} (${i.stock}/${i.reorder})`)
          .join(", ")}.`
      );
    }
    if ((refundAgg?.pendingCount ?? 0) > 0) {
      recommendations.push(
        `${refundAgg.pendingCount} refund request(s) are pending supervisor approval—human authorization required.`
      );
    }
    if (recommendations.length === 0) {
      recommendations.push(
        `No urgent risk flags detected in the last ${input.daysWindow} days; continue monitoring check-in velocity and renewals.`
      );
    }

    const safeguardNote = RESTRICTED_ACTION_PATTERN.test(input.question)
      ? " Note: Gym AI Copilot cannot directly approve refunds, alter prices, activate unpaid subscriptions, grant access overrides, change permissions/commissions, or delete members—those require authorized staff workflow approval."
      : "";

    const answer = [
      `Over the past ${input.daysWindow} days, this gym scope recorded ${
        revenueAgg?.txCount ?? 0
      } POS/billing transactions totaling ${grossRev.toLocaleString()} gross (${cashCollected.toLocaleString()} collected, ${outstandingBalance.toLocaleString()} balance due).`,
      `Members & Subscriptions: ${totalMembers} registered members, ${activeSubs} active, ${expiringSoon} expiring within 7 days, and ${expiredSubs} expired/lapsed.`,
      `Attendance & Facilities: ${recentCheckIns} check-ins in window (${currentlyInside} currently checked in), ${
        eqAgg?.totalAssets ?? 0
      } tracked equipment assets, ${maintenanceSpend.toLocaleString()} recorded maintenance spend, and ${
        lowStockItems.length
      } low-stock product(s).`,
      safeguardNote,
    ]
      .join(" ")
      .trim();

    const evidence = {
      daysWindow: input.daysWindow,
      branchScope: branchId ?? "ALL_AUTHORIZED",
      grossRevenue: grossRev,
      cashCollected,
      outstandingBalance,
      transactionCount: revenueAgg?.txCount ?? 0,
      totalMembers,
      activeSubscriptions: activeSubs,
      expiringWithin7Days: expiringSoon,
      expiredSubscriptions: expiredSubs,
      checkInsInWindow: recentCheckIns,
      currentlyInside,
      totalEquipmentAssets: eqAgg?.totalAssets ?? 0,
      maintenanceSpend,
      lowStockCount: lowStockItems.length,
      pendingRefundCount: refundAgg?.pendingCount ?? 0,
    };

    const latencyMs = Math.max(1, Date.now() - startedAt);

    const [saved] = await db
      .insert(aiRequests)
      .values({
        tenantId,
        branchId: branchId ?? null,
        requestedByUserId: auth.userId,
        intent,
        question: input.question,
        answer,
        evidence,
        recommendations,
        requiresHumanApproval: true,
        latencyMs,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: branchId ?? null,
      userId: auth.userId,
      action: "ai_copilot.query",
      resourceType: "ai_request",
      resourceId: saved.id,
      ipAddress,
      afterValues: { intent, daysWindow: input.daysWindow },
    });

    return saved;
  }

  async history(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, branchId);
    const conds = [eq(aiRequests.tenantId, tenantId)];
    if (resolvedBranch) conds.push(eq(aiRequests.branchId, resolvedBranch));

    return db
      .select()
      .from(aiRequests)
      .where(and(...conds))
      .orderBy(desc(aiRequests.createdAt))
      .limit(30);
  }
}

export const aiCopilotService = new AiCopilotService();