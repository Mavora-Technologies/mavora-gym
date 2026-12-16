import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db";
import { frontDeskActivityLogs } from "../../db/schema/reception";
import {
  branches,
  members,
  memberships,
  attendanceRecords,
  payments,
  fitnessClasses,
  classBookings,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { ForbiddenError, NotFoundError, BadRequestError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import {
  ValidateQrOrCheckinInput,
  QuickBookClassInput,
} from "./reception.validation";

export class ReceptionService {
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

  async getDeskOverview(auth: AuthContext, branchId?: string, search?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, branchId);
    const q = (search || "").trim().toLowerCase();

    const allMembers: any[] = await db
      .select()
      .from(members)
      .where(
        resolvedBranch
          ? and(eq(members.tenantId, tenantId), eq(members.branchId, resolvedBranch))
          : eq(members.tenantId, tenantId)
      );

    const allMemberships: any[] = await db
      .select()
      .from(memberships)
      .where(eq(memberships.tenantId, tenantId));

    const allAttendance: any[] = await db
      .select()
      .from(attendanceRecords)
      .where(
        resolvedBranch
          ? and(
              eq(attendanceRecords.tenantId, tenantId),
              eq(attendanceRecords.branchId, resolvedBranch)
            )
          : eq(attendanceRecords.tenantId, tenantId)
      );

    const allPayments: any[] = await db
      .select()
      .from(payments)
      .where(eq(payments.tenantId, tenantId));

    const allClasses: any[] = await db
      .select()
      .from(fitnessClasses)
      .where(
        resolvedBranch
          ? and(
              eq(fitnessClasses.tenantId, tenantId),
              eq(fitnessClasses.branchId, resolvedBranch)
            )
          : eq(fitnessClasses.tenantId, tenantId)
      );

    const allBookings: any[] = await db
      .select()
      .from(classBookings)
      .where(eq(classBookings.tenantId, tenantId));

    const todayStr = new Date().toISOString().slice(0, 10);
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    const activeMemberships = allMemberships.filter((m) => m.status === "active");
    const expiringSoonCount = allMemberships.filter((m) => {
      const endRaw = m.endDate || m.expiresAt;
      if (!endRaw) return false;
      const ms = new Date(endRaw).getTime();
      return ms >= now && ms <= now + sevenDaysMs;
    }).length;

    const todayAttendance = allAttendance.filter((a) => {
      const ts = a.checkedInAt || a.createdAt;
      return ts && new Date(ts).toISOString().slice(0, 10) === todayStr;
    });

    const currentlyInside = todayAttendance.filter((a) => !a.checkedOutAt).length;
    const failedOrPendingPayments = allPayments.filter(
      (p) => p.status === "failed" || p.status === "pending"
    );
    const newTodayCount = allMembers.filter((m) => {
      const ts = m.createdAt;
      return ts && new Date(ts).toISOString().slice(0, 10) === todayStr;
    }).length;

    const memberMap = new Map(allMembers.map((m) => [m.id, m]));
    const filteredMembers = allMembers
      .filter((m) => {
        if (!q) return true;
        const name = `${m.firstName ?? ""} ${m.lastName ?? ""} ${m.fullName ?? ""}`.toLowerCase();
        const code = String(m.memberCode || m.qrToken || m.id).toLowerCase();
        const phone = String(m.phone || "").toLowerCase();
        return name.includes(q) || code.includes(q) || phone.includes(q);
      })
      .slice(0, 20)
      .map((m) => {
        const sub = allMemberships.find((s) => s.memberId === m.id && s.status === "active") ||
          allMemberships.find((s) => s.memberId === m.id);
        return {
          id: m.id,
          name:
            `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() ||
            m.fullName ||
            m.id.slice(0, 8),
          phone: m.phone ?? "",
          qrToken: m.qrToken || m.memberCode || m.id.slice(0, 8),
          memberStatus: m.status || "active",
          membershipStatus: sub?.status || "none",
          membershipEndDate: sub?.endDate || sub?.expiresAt || null,
        };
      });

    const bookingCountByClass = new Map<string, number>();
    for (const b of allBookings) {
      if (b.status !== "cancelled") {
        bookingCountByClass.set(b.classId, (bookingCountByClass.get(b.classId) || 0) + 1);
      }
    }

    const classesSummary = allClasses.slice(0, 15).map((c) => {
      const booked = bookingCountByClass.get(c.id) || 0;
      const cap = Number(c.capacity ?? c.maxCapacity ?? 20);
      return {
        id: c.id,
        title: c.title || c.name || "Class",
        startsAt: c.startsAt || c.startTime || null,
        booked,
        capacity: cap,
        availableSpots: Math.max(0, cap - booked),
      };
    });

    const recentCheckins = todayAttendance.slice(-15).reverse().map((a) => {
      const m = memberMap.get(a.memberId);
      return {
        id: a.id,
        memberId: a.memberId,
        memberName: m
          ? `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() || m.id.slice(0, 8)
          : a.memberId?.slice(0, 8) || "Member",
        status: a.status || "checked_in",
        checkedInAt: a.checkedInAt || a.createdAt,
        checkedOutAt: a.checkedOutAt || null,
      };
    });

    const activityLogs = await db
      .select()
      .from(frontDeskActivityLogs)
      .where(eq(frontDeskActivityLogs.tenantId, tenantId))
      .orderBy(desc(frontDeskActivityLogs.createdAt))
      .limit(15);

    return {
      kpis: {
        registeredMembers: allMembers.length,
        newRegisteredToday: newTodayCount,
        activeMemberships: activeMemberships.length,
        expiringSoon: expiringSoonCount,
        todayCheckins: todayAttendance.length,
        currentlyInside,
        failedOrPendingPayments: failedOrPendingPayments.length,
        scheduledClasses: allClasses.length,
      },
      members: filteredMembers,
      classes: classesSummary,
      recentCheckins,
      activityLogs,
    };
  }

  async validateQrOrCheckin(
    auth: AuthContext,
    input: ValidateQrOrCheckinInput,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, input.branchId);
    const token = input.tokenOrQuery.trim().toLowerCase();

    const tenantMembers: any[] = await db
      .select()
      .from(members)
      .where(eq(members.tenantId, tenantId));

    const member = tenantMembers.find(
      (m) =>
        String(m.id).toLowerCase() === token ||
        String(m.qrToken || "").toLowerCase() === token ||
        String(m.memberCode || "").toLowerCase() === token ||
        String(m.phone || "").toLowerCase() === token
    );

    if (!member) {
      return {
        outcome: "invalid_qr_code",
        allowed: false,
        message: "No matching member QR token, code, or phone found in this gym.",
      };
    }

    if (resolvedBranch && member.branchId && member.branchId !== resolvedBranch) {
      return {
        outcome: "unauthorized_branch",
        allowed: false,
        memberId: member.id,
        message: "Member is registered to a different branch.",
      };
    }

    if (member.status === "suspended" || member.status === "archived") {
      return {
        outcome: "membership_suspended",
        allowed: false,
        memberId: member.id,
        message: `Member account status is '${member.status}'.`,
      };
    }

    const memberSubs: any[] = await db
      .select()
      .from(memberships)
      .where(
        and(eq(memberships.tenantId, tenantId), eq(memberships.memberId, member.id))
      );

    const activeSub = memberSubs.find((s) => s.status === "active");
    if (!activeSub) {
      const latest = memberSubs[memberSubs.length - 1];
      return {
        outcome: latest?.status === "frozen" ? "membership_frozen" : "membership_expired_or_inactive",
        allowed: false,
        memberId: member.id,
        message: latest
          ? `Membership status is '${latest.status}'.`
          : "No active membership found for this member.",
      };
    }

    const endRaw = activeSub.endDate || activeSub.expiresAt;
    if (endRaw && new Date(endRaw).getTime() < Date.now()) {
      return {
        outcome: "membership_expired",
        allowed: false,
        memberId: member.id,
        message: "Active subscription end date has passed.",
      };
    }

    let createdAttendanceId: string | null = null;
    if (input.recordCheckin) {
      const [inserted] = await db
        .insert(attendanceRecords)
        .values({
          tenantId,
          branchId: resolvedBranch || member.branchId || null,
          memberId: member.id,
          membershipId: activeSub.id,
          source: "qr_desk",
          status: "checked_in",
          checkedInAt: new Date(),
        } as any)
        .returning({ id: attendanceRecords.id });
      createdAttendanceId = inserted?.id ?? null;

      await db.insert(frontDeskActivityLogs).values({
        tenantId,
        branchId: resolvedBranch || member.branchId || null,
        memberId: member.id,
        actionType: "qr_checkin",
        summary: `Checked in ${member.firstName ?? ""} ${member.lastName ?? ""}`.trim(),
        createdByUserId: auth.userId,
      });

      await recordAuditLog({
        tenantId,
        branchId: resolvedBranch || member.branchId || null,
        userId: auth.userId,
        action: "reception.qr_checkin",
        resourceType: "attendance_record",
        resourceId: createdAttendanceId || member.id,
        ipAddress,
        afterValues: { memberId: member.id, membershipId: activeSub.id },
      });
    }

    return {
      outcome: "access_granted",
      allowed: true,
      memberId: member.id,
      memberName: `${member.firstName ?? ""} ${member.lastName ?? ""}`.trim(),
      attendanceId: createdAttendanceId,
      message: input.recordCheckin
        ? "Access granted and check-in recorded."
        : "QR token is valid and membership is active.",
    };
  }

  async quickBookClass(
    auth: AuthContext,
    input: QuickBookClassInput,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [cls] = await db
      .select()
      .from(fitnessClasses)
      .where(and(eq(fitnessClasses.id, input.classId), eq(fitnessClasses.tenantId, tenantId)))
      .limit(1);

    if (!cls) {
      throw new NotFoundError("Class not found in this tenant");
    }

    const existingBookings: any[] = await db
      .select()
      .from(classBookings)
      .where(
        and(
          eq(classBookings.tenantId, tenantId),
          eq(classBookings.classId, cls.id)
        )
      );

    const activeCount = existingBookings.filter((b) => b.status !== "cancelled").length;
    const cap = Number((cls as any).capacity ?? (cls as any).maxCapacity ?? 20);
    if (activeCount >= cap) {
      throw new BadRequestError("Class is already at full capacity");
    }

    const duplicate = existingBookings.find(
      (b) => b.memberId === input.memberId && b.status !== "cancelled"
    );
    if (duplicate) {
      throw new BadRequestError("Member already has an active booking for this class");
    }

    const [created] = await db
      .insert(classBookings)
      .values({
        tenantId,
        branchId: resolvedBranch || (cls as any).branchId || null,
        classId: cls.id,
        memberId: input.memberId,
        status: "confirmed",
      } as any)
      .returning();

    await db.insert(frontDeskActivityLogs).values({
      tenantId,
      branchId: resolvedBranch || (cls as any).branchId || null,
      memberId: input.memberId,
      actionType: "quick_book_class",
      summary: `Booked class ${(cls as any).title || (cls as any).name || cls.id.slice(0, 8)}`,
      createdByUserId: auth.userId,
    });

    await recordAuditLog({
      tenantId,
      branchId: resolvedBranch || (cls as any).branchId || null,
      userId: auth.userId,
      action: "reception.quick_book_class",
      resourceType: "class_booking",
      resourceId: created.id,
      ipAddress,
      afterValues: { classId: cls.id, memberId: input.memberId },
    });

    return created;
  }
}

export const receptionService = new ReceptionService();