import crypto from "crypto";
import { and, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  tenants,
  branches,
  branchSettings,
  members,
  memberships,
  membershipPlans,
  membershipPlanBranches,
  attendanceRecords,
  accessPolicies,
  accessDevices,
  accessEvents,
  accessOverrides,
  payments,
  sales,
  fitnessClasses,
  users,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { z } from "zod";
import {
  scanCheckInSchema,
  manualOverrideSchema,
  checkOutSchema,
  upsertAccessPolicySchema,
  createAccessDeviceSchema,
  updateAccessDeviceSchema,
} from "./attendance.validation";

export type AccessDecision =
  | "ACCESS_GRANTED"
  | "MEMBERSHIP_EXPIRED"
  | "MEMBERSHIP_FROZEN"
  | "MEMBERSHIP_SUSPENDED"
  | "OUTSTANDING_PAYMENT_RESTRICTION"
  | "UNAUTHORIZED_BRANCH"
  | "OUTSIDE_PERMITTED_HOURS"
  | "MEMBERSHIP_NOT_YET_ACTIVE"
  | "INVALID_QR_CODE"
  | "DUPLICATE_ENTRY_ATTEMPT"
  | "MANUAL_REVIEW_REQUIRED";

function hashPresentedToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function getLocalClock(timezone: string, at: Date = new Date()): { weekday: string; hhmm: string } {
  const safeTz = timezone || "Africa/Nairobi";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: safeTz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(at);

  const weekday = (parts.find((p) => p.type === "weekday")?.value || "mon")
    .slice(0, 3)
    .toLowerCase();
  const hour = parts.find((p) => p.type === "hour")?.value || "00";
  const minute = parts.find((p) => p.type === "minute")?.value || "00";
  return { weekday, hhmm: `${hour}:${minute}` };
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

function endOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
}

export class AttendanceService {
  private async resolveAuthorizedBranch(
    auth: AuthContext,
    requestedBranchId?: string
  ): Promise<{ id: string; name: string; code: string }> {
    const tenantId = auth.tenantId!;
    const isOwner =
      auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
    const targetBranchId = requestedBranchId || auth.activeBranchId || auth.allowedBranchIds[0];

    if (!targetBranchId) {
      throw new BadRequestError("Branch context is required for access operations");
    }

    const [branch] = await db
      .select({ id: branches.id, name: branches.name, code: branches.code })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, targetBranchId)))
      .limit(1);

    if (!branch) {
      throw new ForbiddenError("Selected branch does not belong to your organization");
    }

    if (!isOwner && !auth.allowedBranchIds.includes(branch.id)) {
      throw new ForbiddenError("You are not authorized for this branch");
    }

    return branch;
  }

  private async getEffectiveBranchPolicy(tenantId: string, branchId: string) {
    const [[policy], [settings]] = await Promise.all([
      db
        .select()
        .from(accessPolicies)
        .where(and(eq(accessPolicies.tenantId, tenantId), eq(accessPolicies.branchId, branchId)))
        .limit(1),
      db
        .select()
        .from(branchSettings)
        .where(and(eq(branchSettings.tenantId, tenantId), eq(branchSettings.branchId, branchId)))
        .limit(1),
    ]);

    return {
      maxOccupancy: policy?.maxOccupancy ?? 120,
      duplicateCheckInWindowMinutes:
        policy?.duplicateCheckInWindowMinutes ?? settings?.duplicateCheckInMinutes ?? 15,
      autoReconcileHours: policy?.autoReconcileHours ?? 6,
      requireFullPaymentForEntry: policy?.requireFullPaymentForEntry ?? true,
      allowOfflineFallback: policy?.allowOfflineFallback ?? false,
    };
  }

  /**
   * Core 11-Decision Server-Side QR / Member Access Validation Engine
   */
  async validateAndCheckIn(
    auth: AuthContext,
    input: z.infer<typeof scanCheckInSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branch = await this.resolveAuthorizedBranch(auth, input.branchId);
    const policy = await this.getEffectiveBranchPolicy(tenantId, branch.id);
    const now = new Date();

    const accessMethod = input.qrToken ? "qr" : "member_number";
    const presentedTokenHash = input.qrToken ? hashPresentedToken(input.qrToken) : null;

    // Helper to persist every denied access attempt cleanly
    const recordDenial = async (params: {
      decision: AccessDecision;
      reason: string;
      member?: {
        id: string;
        memberNumber: string;
        firstName: string;
        lastName: string;
        status: string;
      } | null;
      membershipId?: string | null;
      planName?: string | null;
      endDate?: Date | null;
    }) => {
      const [event] = await db
        .insert(accessEvents)
        .values({
          tenantId,
          branchId: branch.id,
          memberId: params.member?.id ?? null,
          membershipId: params.membershipId ?? null,
          deviceId: input.deviceId ?? null,
          presentedTokenHash,
          accessMethod,
          decision: params.decision,
          denialReason: params.reason,
          processedByUserId: auth.userId,
          occurredAt: now,
        })
        .returning();

      return {
        granted: false,
        decision: params.decision,
        reason: params.reason,
        accessEventId: event.id,
        branch: { id: branch.id, name: branch.name, code: branch.code },
        member: params.member
          ? {
              id: params.member.id,
              memberNumber: params.member.memberNumber,
              fullName: `${params.member.firstName} ${params.member.lastName}`,
              status: params.member.status,
            }
          : null,
        subscription: params.membershipId
          ? {
              id: params.membershipId,
              planName: params.planName ?? null,
              endDate: params.endDate ?? null,
            }
          : null,
        attendanceRecord: null,
      };
    };

    // 1. Validate optional device belongs to tenant
    if (input.deviceId) {
      const [dev] = await db
        .select({ id: accessDevices.id })
        .from(accessDevices)
        .where(and(eq(accessDevices.tenantId, tenantId), eq(accessDevices.id, input.deviceId)))
        .limit(1);
      if (!dev) {
        throw new ForbiddenError("Access device does not belong to this organization");
      }
    }

    // 2. Lookup Member strictly inside THIS tenant
    const lookupCond = input.qrToken
      ? eq(members.qrToken, input.qrToken)
      : input.memberId
      ? eq(members.id, input.memberId)
      : eq(members.memberNumber, input.memberNumber!);

    const [member] = await db
      .select()
      .from(members)
      .where(and(eq(members.tenantId, tenantId), lookupCond))
      .limit(1);

    if (!member) {
      return recordDenial({
        decision: "INVALID_QR_CODE",
        reason: input.qrToken
          ? "QR code is unrecognized, revoked, or does not belong to this gym"
          : "Member record not found in this organization",
      });
    }

    // 3. Account-level restrictions
    if (member.status === "suspended") {
      return recordDenial({
        decision: "MEMBERSHIP_SUSPENDED",
        reason: "Member account is currently suspended",
        member,
      });
    }
    if (member.status === "archived") {
      return recordDenial({
        decision: "MANUAL_REVIEW_REQUIRED",
        reason: "Member account is archived and requires supervisor review",
        member,
      });
    }

    // 4. Load member subscriptions (latest first)
    const subs = await db
      .select({
        sub: memberships,
        plan: membershipPlans,
      })
      .from(memberships)
      .innerJoin(
        membershipPlans,
        and(eq(memberships.planId, membershipPlans.id), eq(membershipPlans.tenantId, tenantId))
      )
      .where(and(eq(memberships.tenantId, tenantId), eq(memberships.memberId, member.id)))
      .orderBy(desc(memberships.endDate), desc(memberships.createdAt));

    if (subs.length === 0) {
      return recordDenial({
        decision: "MEMBERSHIP_NOT_YET_ACTIVE",
        reason: "No membership subscription assigned to this member",
        member,
      });
    }

    // Prefer an active subscription if multiple historical rows exist
    const activeEntry = subs.find((s) => s.sub.status === "active");
    const chosen = activeEntry ?? subs[0];
    const { sub, plan } = chosen;

    // 5. Evaluate subscription status & payment rules
    if (sub.status === "frozen" || member.status === "frozen") {
      return recordDenial({
        decision: "MEMBERSHIP_FROZEN",
        reason: "Membership is currently frozen and cannot be used for ordinary gym entry",
        member,
        membershipId: sub.id,
        planName: plan.name,
        endDate: sub.endDate,
      });
    }

    if (sub.status === "pending") {
      if (policy.requireFullPaymentForEntry && sub.paymentStatus !== "paid") {
        return recordDenial({
          decision: "OUTSTANDING_PAYMENT_RESTRICTION",
          reason: "Subscription payment is incomplete or awaiting confirmation",
          member,
          membershipId: sub.id,
          planName: plan.name,
          endDate: sub.endDate,
        });
      }
      return recordDenial({
        decision: "MEMBERSHIP_NOT_YET_ACTIVE",
        reason: "Membership subscription is pending activation",
        member,
        membershipId: sub.id,
        planName: plan.name,
        endDate: sub.endDate,
      });
    }

    if (sub.status === "cancelled") {
      return recordDenial({
        decision: "MANUAL_REVIEW_REQUIRED",
        reason: "Latest membership subscription was cancelled",
        member,
        membershipId: sub.id,
        planName: plan.name,
        endDate: sub.endDate,
      });
    }

    if (sub.status === "expired" || sub.endDate < now) {
      // Auto-sync overdue active status to expired inside DB
      if (sub.status === "active" && sub.endDate < now) {
        await db
          .update(memberships)
          .set({ status: "expired", updatedAt: now })
          .where(and(eq(memberships.tenantId, tenantId), eq(memberships.id, sub.id)));
        await db
          .update(members)
          .set({ status: "expired", updatedAt: now })
          .where(and(eq(members.tenantId, tenantId), eq(members.id, member.id)));
      }
      return recordDenial({
        decision: "MEMBERSHIP_EXPIRED",
        reason: `Membership expired on ${sub.endDate.toLocaleDateString()}`,
        member,
        membershipId: sub.id,
        planName: plan.name,
        endDate: sub.endDate,
      });
    }

    if (sub.startDate > now) {
      return recordDenial({
        decision: "MEMBERSHIP_NOT_YET_ACTIVE",
        reason: `Membership starts on ${sub.startDate.toLocaleDateString()}`,
        member,
        membershipId: sub.id,
        planName: plan.name,
        endDate: sub.endDate,
      });
    }

    if (policy.requireFullPaymentForEntry && sub.paymentStatus !== "paid") {
      return recordDenial({
        decision: "OUTSTANDING_PAYMENT_RESTRICTION",
        reason: "Outstanding balance must be cleared before gym entry",
        member,
        membershipId: sub.id,
        planName: plan.name,
        endDate: sub.endDate,
      });
    }

    // 6. Branch Eligibility Check
    if (!plan.allowAllBranches) {
      const permittedRows = await db
        .select({ branchId: membershipPlanBranches.branchId })
        .from(membershipPlanBranches)
        .where(
          and(
            eq(membershipPlanBranches.tenantId, tenantId),
            eq(membershipPlanBranches.planId, plan.id)
          )
        );
      const allowedSet = new Set(
        permittedRows.length > 0 ? permittedRows.map((r) => r.branchId) : [sub.branchId]
      );
      if (!allowedSet.has(branch.id)) {
        return recordDenial({
          decision: "UNAUTHORIZED_BRANCH",
          reason: `Membership plan "${plan.name}" is not valid for branch ${branch.name}`,
          member,
          membershipId: sub.id,
          planName: plan.name,
          endDate: sub.endDate,
        });
      }
    }

    // 7. Permitted Access Days & Hours Check (Tenant Timezone)
    const [tenantRow] = await db
      .select({ timezone: tenants.timezone })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);

    const { weekday, hhmm } = getLocalClock(tenantRow?.timezone || "Africa/Nairobi", now);
    const allowedDays = plan.accessDays
      .toLowerCase()
      .split(",")
      .map((d) => d.trim());

    if (
      !allowedDays.includes(weekday) ||
      hhmm < plan.accessStartTime ||
      hhmm > plan.accessEndTime
    ) {
      return recordDenial({
        decision: "OUTSIDE_PERMITTED_HOURS",
        reason: `Plan "${plan.name}" permits entry ${plan.accessStartTime}–${plan.accessEndTime} (${plan.accessDays})`,
        member,
        membershipId: sub.id,
        planName: plan.name,
        endDate: sub.endDate,
      });
    }

    // 8. Duplicate Entry Protection (already inside OR within cooldown window)
    const windowCutoff = new Date(
      now.getTime() - policy.duplicateCheckInWindowMinutes * 60 * 1000
    );
    const reconcileCutoff = new Date(
      now.getTime() - policy.autoReconcileHours * 60 * 60 * 1000
    );

    const [recentVisit] = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.tenantId, tenantId),
          eq(attendanceRecords.memberId, member.id),
          gte(attendanceRecords.checkedInAt, reconcileCutoff)
        )
      )
      .orderBy(desc(attendanceRecords.checkedInAt))
      .limit(1);

    if (
      recentVisit &&
      (recentVisit.checkedOutAt === null || recentVisit.checkedInAt >= windowCutoff)
    ) {
      return recordDenial({
        decision: "DUPLICATE_ENTRY_ATTEMPT",
        reason:
          recentVisit.checkedOutAt === null
            ? "Member is already checked in and has not checked out"
            : `Duplicate scan within ${policy.duplicateCheckInWindowMinutes}-minute cooldown window`,
        member,
        membershipId: sub.id,
        planName: plan.name,
        endDate: sub.endDate,
      });
    }

    // 9. ACCESS GRANTED — Atomically record attendance + access event
    const grantedResult = await db.transaction(async (tx) => {
      const [attendance] = await tx
        .insert(attendanceRecords)
        .values({
          tenantId,
          branchId: branch.id,
          memberId: member.id,
          membershipId: sub.id,
          checkInMethod: accessMethod,
          checkedInAt: now,
          recordedByUserId: auth.userId,
        })
        .returning();

      const [event] = await tx
        .insert(accessEvents)
        .values({
          tenantId,
          branchId: branch.id,
          memberId: member.id,
          membershipId: sub.id,
          deviceId: input.deviceId ?? null,
          attendanceRecordId: attendance.id,
          presentedTokenHash,
          accessMethod,
          decision: "ACCESS_GRANTED",
          processedByUserId: auth.userId,
          occurredAt: now,
        })
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: branch.id,
          userId: auth.userId,
          action: "attendance.checked_in",
          resourceType: "attendance_record",
          resourceId: attendance.id,
          ipAddress,
          afterValues: {
            memberId: member.id,
            memberNumber: member.memberNumber,
            method: accessMethod,
          },
        },
        tx
      );

      return { attendance, event };
    });

    return {
      granted: true,
      decision: "ACCESS_GRANTED" as AccessDecision,
      reason: "Entry validated and recorded",
      accessEventId: grantedResult.event.id,
      branch: { id: branch.id, name: branch.name, code: branch.code },
      member: {
        id: member.id,
        memberNumber: member.memberNumber,
        fullName: `${member.firstName} ${member.lastName}`,
        status: member.status,
      },
      subscription: {
        id: sub.id,
        planName: plan.name,
        endDate: sub.endDate,
      },
      attendanceRecord: grantedResult.attendance,
    };
  }

  /**
   * Authorized Manual Override (requires attendance.override + mandatory reason)
   */
  async manualOverrideCheckIn(
    auth: AuthContext,
    input: z.infer<typeof manualOverrideSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branch = await this.resolveAuthorizedBranch(auth, input.branchId);
    const now = new Date();

    return db.transaction(async (tx) => {
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberId)))
        .limit(1);

      if (!member) throw new NotFoundError("Member not found");

      const [attendance] = await tx
        .insert(attendanceRecords)
        .values({
          tenantId,
          branchId: branch.id,
          memberId: member.id,
          checkInMethod: "manual_override",
          checkedInAt: now,
          recordedByUserId: auth.userId,
          overrideReason: input.reason,
        })
        .returning();

      const [event] = await tx
        .insert(accessEvents)
        .values({
          tenantId,
          branchId: branch.id,
          memberId: member.id,
          deviceId: input.deviceId ?? null,
          attendanceRecordId: attendance.id,
          accessMethod: "manual_override",
          decision: "ACCESS_GRANTED",
          denialReason: `Manual Override: ${input.reason}`,
          processedByUserId: auth.userId,
          occurredAt: now,
        })
        .returning();

      const [override] = await tx
        .insert(accessOverrides)
        .values({
          tenantId,
          branchId: branch.id,
          memberId: member.id,
          accessEventId: event.id,
          attendanceRecordId: attendance.id,
          authorizedByUserId: auth.userId,
          reason: input.reason,
        })
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: branch.id,
          userId: auth.userId,
          action: "attendance.manual_override",
          resourceType: "access_override",
          resourceId: override.id,
          ipAddress,
          reason: input.reason,
          afterValues: {
            memberId: member.id,
            memberNumber: member.memberNumber,
            attendanceRecordId: attendance.id,
          },
        },
        tx
      );

      return { attendance, event, override };
    });
  }

  /**
   * Member Check-out
   */
  async checkOut(
    auth: AuthContext,
    input: z.infer<typeof checkOutSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const now = new Date();

    const conditions = [
      eq(attendanceRecords.tenantId, tenantId),
      isNull(attendanceRecords.checkedOutAt),
    ];

    if (input.attendanceId) {
      conditions.push(eq(attendanceRecords.id, input.attendanceId));
    } else if (input.memberId) {
      conditions.push(eq(attendanceRecords.memberId, input.memberId));
    }

    const [openRecord] = await db
      .select()
      .from(attendanceRecords)
      .where(and(...conditions))
      .orderBy(desc(attendanceRecords.checkedInAt))
      .limit(1);

    if (!openRecord) {
      throw new NotFoundError("No active open check-in found for checkout");
    }

    const [updated] = await db
      .update(attendanceRecords)
      .set({ checkedOutAt: now })
      .where(
        and(eq(attendanceRecords.tenantId, tenantId), eq(attendanceRecords.id, openRecord.id))
      )
      .returning();

    const durationMinutes = Math.max(
      0,
      Math.round((now.getTime() - updated.checkedInAt.getTime()) / 60000)
    );

    await recordAuditLog({
      tenantId,
      branchId: updated.branchId,
      userId: auth.userId,
      action: "attendance.checked_out",
      resourceType: "attendance_record",
      resourceId: updated.id,
      ipAddress,
      afterValues: { memberId: updated.memberId, durationMinutes },
    });

    return { attendance: updated, durationMinutes };
  }

  /**
   * Dedicated Receptionist & Front-Desk Workspace Live Feed
   */
  async getReceptionWorkspace(auth: AuthContext, requestedBranchId?: string) {
    const tenantId = auth.tenantId!;
    const branch = await this.resolveAuthorizedBranch(auth, requestedBranchId);
    const policy = await this.getEffectiveBranchPolicy(tenantId, branch.id);

    const todayStart = startOfToday();
    const todayEnd = endOfToday();
    const now = new Date();
    const reconcileCutoff = new Date(
      now.getTime() - policy.autoReconcileHours * 60 * 60 * 1000
    );
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [
      currentlyInsideRows,
      [todayCheckInsRow],
      [todayCheckOutsRow],
      [todayRegistrationsRow],
      [activeMembersRow],
      [expiringSoonRow],
      [pendingFailedPaymentsRow],
      [outstandingBalancesRow],
      todaysClassesRows,
      recentEventsRows,
    ] = await Promise.all([
      db
        .select({
          attendanceId: attendanceRecords.id,
          memberId: members.id,
          memberNumber: members.memberNumber,
          fullName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
          phone: members.phone,
          checkInMethod: attendanceRecords.checkInMethod,
          checkedInAt: attendanceRecords.checkedInAt,
        })
        .from(attendanceRecords)
        .innerJoin(
          members,
          and(eq(attendanceRecords.memberId, members.id), eq(members.tenantId, tenantId))
        )
        .where(
          and(
            eq(attendanceRecords.tenantId, tenantId),
            eq(attendanceRecords.branchId, branch.id),
            isNull(attendanceRecords.checkedOutAt),
            gte(attendanceRecords.checkedInAt, reconcileCutoff)
          )
        )
        .orderBy(desc(attendanceRecords.checkedInAt)),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.tenantId, tenantId),
            eq(attendanceRecords.branchId, branch.id),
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
            eq(attendanceRecords.branchId, branch.id),
            gte(attendanceRecords.checkedOutAt, todayStart),
            lte(attendanceRecords.checkedOutAt, todayEnd)
          )
        ),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(members)
        .where(
          and(
            eq(members.tenantId, tenantId),
            eq(members.branchId, branch.id),
            gte(members.registeredAt, todayStart),
            lte(members.registeredAt, todayEnd)
          )
        ),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(members)
        .where(
          and(
            eq(members.tenantId, tenantId),
            eq(members.branchId, branch.id),
            eq(members.status, "active")
          )
        ),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(memberships)
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            eq(memberships.branchId, branch.id),
            eq(memberships.status, "active"),
            gte(memberships.endDate, now),
            lte(memberships.endDate, in7Days)
          )
        ),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(payments)
        .where(
          and(
            eq(payments.tenantId, tenantId),
            eq(payments.branchId, branch.id),
            inArray(payments.status, ["pending", "failed"])
          )
        ),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(sales)
        .where(
          and(
            eq(sales.tenantId, tenantId),
            eq(sales.branchId, branch.id),
            inArray(sales.status, ["pending", "partial"])
          )
        ),

      db
        .select({
          id: fitnessClasses.id,
          name: fitnessClasses.name,
          category: fitnessClasses.category,
          room: fitnessClasses.room,
          scheduledStart: fitnessClasses.scheduledStart,
          scheduledEnd: fitnessClasses.scheduledEnd,
          maxCapacity: fitnessClasses.maxCapacity,
        })
        .from(fitnessClasses)
        .where(
          and(
            eq(fitnessClasses.tenantId, tenantId),
            eq(fitnessClasses.branchId, branch.id),
            gte(fitnessClasses.scheduledStart, todayStart),
            lte(fitnessClasses.scheduledStart, todayEnd)
          )
        )
        .orderBy(fitnessClasses.scheduledStart),

      db
        .select({
          id: accessEvents.id,
          decision: accessEvents.decision,
          accessMethod: accessEvents.accessMethod,
          denialReason: accessEvents.denialReason,
          occurredAt: accessEvents.occurredAt,
          memberId: members.id,
          memberNumber: members.memberNumber,
          memberName: sql<string | null>`CASE WHEN ${members.id} IS NOT NULL THEN ${members.firstName} || ' ' || ${members.lastName} ELSE NULL END`,
        })
        .from(accessEvents)
        .leftJoin(
          members,
          and(eq(accessEvents.memberId, members.id), eq(members.tenantId, tenantId))
        )
        .where(
          and(eq(accessEvents.tenantId, tenantId), eq(accessEvents.branchId, branch.id))
        )
        .orderBy(desc(accessEvents.occurredAt))
        .limit(15),
    ]);

    const currentOccupancy = currentlyInsideRows.length;
    const occupancyPercent = Math.min(
      100,
      Math.round((currentOccupancy / Math.max(1, policy.maxOccupancy)) * 100)
    );

    return {
      branch,
      occupancy: {
        current: currentOccupancy,
        capacity: policy.maxOccupancy,
        percent: occupancyPercent,
        entriesToday: todayCheckInsRow?.count ?? 0,
        exitsToday: todayCheckOutsRow?.count ?? 0,
        reconcileWindowHours: policy.autoReconcileHours,
      },
      summary: {
        todayRegistrations: todayRegistrationsRow?.count ?? 0,
        activeMembers: activeMembersRow?.count ?? 0,
        expiringWithin7Days: expiringSoonRow?.count ?? 0,
        pendingOrFailedPayments: pendingFailedPaymentsRow?.count ?? 0,
        outstandingBalancesCount: outstandingBalancesRow?.count ?? 0,
      },
      currentlyInside: currentlyInsideRows,
      todaysClasses: todaysClassesRows,
      recentAccessEvents: recentEventsRows,
    };
  }

  /**
   * Attendance & Access Logs Queries
   */
  async listAttendanceRecords(
    auth: AuthContext,
    query: { branchId?: string; memberId?: string; page: number; limit: number }
  ) {
    const tenantId = auth.tenantId!;
    const isOwner =
      auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
    const conditions = [eq(attendanceRecords.tenantId, tenantId)];

    const targetBranch = query.branchId || auth.activeBranchId || undefined;
    if (targetBranch) {
      if (!isOwner && !auth.allowedBranchIds.includes(targetBranch)) {
        throw new ForbiddenError("Unauthorized branch access");
      }
      conditions.push(eq(attendanceRecords.branchId, targetBranch));
    } else if (!isOwner) {
      if (auth.allowedBranchIds.length === 0) return { items: [], total: 0 };
      conditions.push(inArray(attendanceRecords.branchId, auth.allowedBranchIds));
    }

    if (query.memberId) {
      conditions.push(eq(attendanceRecords.memberId, query.memberId));
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [items, countRows] = await Promise.all([
      db
        .select({
          id: attendanceRecords.id,
          memberId: members.id,
          memberNumber: members.memberNumber,
          memberName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
          branchId: branches.id,
          branchName: branches.name,
          checkInMethod: attendanceRecords.checkInMethod,
          checkedInAt: attendanceRecords.checkedInAt,
          checkedOutAt: attendanceRecords.checkedOutAt,
          overrideReason: attendanceRecords.overrideReason,
          recordedByName: sql<string | null>`CASE WHEN ${users.id} IS NOT NULL THEN ${users.firstName} || ' ' || ${users.lastName} ELSE NULL END`,
        })
        .from(attendanceRecords)
        .innerJoin(
          members,
          and(eq(attendanceRecords.memberId, members.id), eq(members.tenantId, tenantId))
        )
        .innerJoin(
          branches,
          and(eq(attendanceRecords.branchId, branches.id), eq(branches.tenantId, tenantId))
        )
        .leftJoin(users, eq(attendanceRecords.recordedByUserId, users.id))
        .where(whereClause)
        .orderBy(desc(attendanceRecords.checkedInAt))
        .limit(query.limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .where(whereClause),
    ]);

    return { items, total: countRows[0]?.count ?? 0 };
  }

  async listAccessEvents(
    auth: AuthContext,
    query: { branchId?: string; decision?: string; page: number; limit: number }
  ) {
    const tenantId = auth.tenantId!;
    const isOwner =
      auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
    const conditions = [eq(accessEvents.tenantId, tenantId)];

    const targetBranch = query.branchId || auth.activeBranchId || undefined;
    if (targetBranch) {
      if (!isOwner && !auth.allowedBranchIds.includes(targetBranch)) {
        throw new ForbiddenError("Unauthorized branch access");
      }
      conditions.push(eq(accessEvents.branchId, targetBranch));
    } else if (!isOwner) {
      if (auth.allowedBranchIds.length === 0) return { items: [], total: 0 };
      conditions.push(inArray(accessEvents.branchId, auth.allowedBranchIds));
    }

    if (query.decision) {
      conditions.push(eq(accessEvents.decision, query.decision as AccessDecision));
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [items, countRows] = await Promise.all([
      db
        .select({
          id: accessEvents.id,
          decision: accessEvents.decision,
          accessMethod: accessEvents.accessMethod,
          denialReason: accessEvents.denialReason,
          occurredAt: accessEvents.occurredAt,
          branchName: branches.name,
          memberId: members.id,
          memberNumber: members.memberNumber,
          memberName: sql<string | null>`CASE WHEN ${members.id} IS NOT NULL THEN ${members.firstName} || ' ' || ${members.lastName} ELSE NULL END`,
          processedByName: sql<string | null>`CASE WHEN ${users.id} IS NOT NULL THEN ${users.firstName} || ' ' || ${users.lastName} ELSE NULL END`,
        })
        .from(accessEvents)
        .innerJoin(
          branches,
          and(eq(accessEvents.branchId, branches.id), eq(branches.tenantId, tenantId))
        )
        .leftJoin(
          members,
          and(eq(accessEvents.memberId, members.id), eq(members.tenantId, tenantId))
        )
        .leftJoin(users, eq(accessEvents.processedByUserId, users.id))
        .where(whereClause)
        .orderBy(desc(accessEvents.occurredAt))
        .limit(query.limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(accessEvents)
        .where(whereClause),
    ]);

    return { items, total: countRows[0]?.count ?? 0 };
  }

  /**
   * Branch Access Policy & Hardware Integration Layer
   */
  async getPolicy(auth: AuthContext, requestedBranchId?: string) {
    const branch = await this.resolveAuthorizedBranch(auth, requestedBranchId);
    const policy = await this.getEffectiveBranchPolicy(auth.tenantId!, branch.id);
    return { branch, policy };
  }

  async upsertPolicy(
    auth: AuthContext,
    input: z.infer<typeof upsertAccessPolicySchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branch = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [saved] = await db
      .insert(accessPolicies)
      .values({
        tenantId,
        branchId: branch.id,
        maxOccupancy: input.maxOccupancy,
        duplicateCheckInWindowMinutes: input.duplicateCheckInWindowMinutes,
        autoReconcileHours: input.autoReconcileHours,
        requireFullPaymentForEntry: input.requireFullPaymentForEntry,
        allowOfflineFallback: input.allowOfflineFallback,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [accessPolicies.tenantId, accessPolicies.branchId],
        set: {
          maxOccupancy: input.maxOccupancy,
          duplicateCheckInWindowMinutes: input.duplicateCheckInWindowMinutes,
          autoReconcileHours: input.autoReconcileHours,
          requireFullPaymentForEntry: input.requireFullPaymentForEntry,
          allowOfflineFallback: input.allowOfflineFallback,
          updatedAt: new Date(),
        },
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: branch.id,
      userId: auth.userId,
      action: "access_policy.updated",
      resourceType: "access_policy",
      resourceId: saved.id,
      ipAddress,
      afterValues: saved as unknown as Record<string, unknown>,
    });

    return saved;
  }

  async listDevices(auth: AuthContext, requestedBranchId?: string) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(accessDevices.tenantId, tenantId)];

    const targetBranch = requestedBranchId || auth.activeBranchId || undefined;
    if (targetBranch) {
      const branch = await this.resolveAuthorizedBranch(auth, targetBranch);
      conditions.push(eq(accessDevices.branchId, branch.id));
    }

    return db
      .select({
        id: accessDevices.id,
        branchId: accessDevices.branchId,
        branchName: branches.name,
        name: accessDevices.name,
        deviceCode: accessDevices.deviceCode,
        deviceType: accessDevices.deviceType,
        protocol: accessDevices.protocol,
        endpointUrl: accessDevices.endpointUrl,
        status: accessDevices.status,
        lastHeartbeatAt: accessDevices.lastHeartbeatAt,
        createdAt: accessDevices.createdAt,
      })
      .from(accessDevices)
      .innerJoin(
        branches,
        and(eq(accessDevices.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .where(and(...conditions))
      .orderBy(desc(accessDevices.createdAt));
  }

  async registerDevice(
    auth: AuthContext,
    input: z.infer<typeof createAccessDeviceSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branch = await this.resolveAuthorizedBranch(auth, input.branchId);

    // Hardware starts as "unconfigured" — never pretend untested physical turnstiles/readers are live
    const [device] = await db
      .insert(accessDevices)
      .values({
        tenantId,
        branchId: branch.id,
        name: input.name,
        deviceCode: input.deviceCode.toUpperCase(),
        deviceType: input.deviceType,
        protocol: input.protocol,
        endpointUrl: input.endpointUrl || null,
        status: "unconfigured",
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: branch.id,
      userId: auth.userId,
      action: "access_device.registered",
      resourceType: "access_device",
      resourceId: device.id,
      ipAddress,
      afterValues: { deviceCode: device.deviceCode, deviceType: device.deviceType, status: device.status },
    });

    return device;
  }

  async updateDevice(
    auth: AuthContext,
    deviceId: string,
    input: z.infer<typeof updateAccessDeviceSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(accessDevices)
      .where(and(eq(accessDevices.tenantId, tenantId), eq(accessDevices.id, deviceId)))
      .limit(1);

    if (!existing) throw new NotFoundError("Access device not found");

    const [updated] = await db
      .update(accessDevices)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.protocol !== undefined ? { protocol: input.protocol } : {}),
        ...(input.endpointUrl !== undefined ? { endpointUrl: input.endpointUrl || null } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(accessDevices.tenantId, tenantId), eq(accessDevices.id, deviceId)))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: "access_device.updated",
      resourceType: "access_device",
      resourceId: deviceId,
      ipAddress,
      beforeValues: { status: existing.status, protocol: existing.protocol },
      afterValues: { status: updated.status, protocol: updated.protocol },
    });

    return updated;
  }
}

export const attendanceService = new AttendanceService();