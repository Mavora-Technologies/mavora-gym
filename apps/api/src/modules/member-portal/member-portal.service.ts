import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db";
import { memberLifecycleRequests } from "../../db/schema/member-portal";
import { notificationDispatchLogs } from "../../db/schema/integrations";
import {
  members,
  memberships,
  attendanceRecords,
  payments,
  classBookings,
  fitnessClasses,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { NotFoundError, BadRequestError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import {
  CreateLifecycleRequestInput,
  UpdateMemberContactInput,
} from "./member-portal.validation";

export class MemberPortalService {
  private isStaffOrAdmin(auth: AuthContext) {
    return auth.roleSlugs.some((slug) =>
      [
        "gym_owner",
        "gym_administrator",
        "general_manager",
        "branch_manager",
        "receptionist",
        "front_desk_supervisor",
        "membership_sales_officer",
      ].includes(slug)
    );
  }

  private async resolveMemberForUser(auth: AuthContext, requestedMemberId?: string) {
    const tenantId = auth.tenantId!;
    const rows: any[] = await db
      .select()
      .from(members)
      .where(eq(members.tenantId, tenantId));

    const staffView = this.isStaffOrAdmin(auth);

    if (requestedMemberId) {
      const explicit = rows.find((m) => m.id === requestedMemberId);
      if (!explicit) {
        throw new NotFoundError("Member not found in current tenant");
      }
      return { member: explicit, availableMembers: staffView ? rows : [explicit], isStaffPreview: staffView };
    }

    const match = rows.find(
      (m) =>
        (m.userId && m.userId === auth.userId) ||
        (auth.email &&
          m.email &&
          String(m.email).toLowerCase() === String(auth.email).toLowerCase())
    );

    if (match) {
      return {
        member: match,
        availableMembers: staffView ? rows : [match],
        isStaffPreview: false,
      };
    }

    if (staffView && rows.length > 0) {
      return {
        member: rows[0],
        availableMembers: rows,
        isStaffPreview: true,
      };
    }

    return {
      member: null,
      availableMembers: staffView ? rows : [],
      isStaffPreview: staffView,
    };
  }

  async getOverview(auth: AuthContext, requestedMemberId?: string) {
    const tenantId = auth.tenantId!;
    const { member, availableMembers, isStaffPreview } = await this.resolveMemberForUser(
      auth,
      requestedMemberId
    );

    const memberOptions = availableMembers.map((m) => ({
      id: m.id,
      label:
        `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() ||
        m.fullName ||
        m.email ||
        m.id.slice(0, 8),
      email: m.email ?? null,
      phone: m.phone ?? null,
      status: m.status ?? "active",
    }));

    if (!member) {
      return {
        member: null,
        memberOptions,
        isStaffPreview,
        activeMembership: null,
        memberships: [],
        attendanceCount: 0,
        recentAttendance: [],
        recentPayments: [],
        bookings: [],
        requests: [],
        notifications: [],
      };
    }

    const allMemberships: any[] = await db
      .select()
      .from(memberships)
      .where(
        and(eq(memberships.tenantId, tenantId), eq(memberships.memberId, member.id))
      );

    const activeMembership =
      allMemberships.find((m) => m.status === "active") ||
      allMemberships[allMemberships.length - 1] ||
      null;

    const recentAttendance: any[] = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.tenantId, tenantId),
          eq(attendanceRecords.memberId, member.id)
        )
      )
      .limit(20);

    const recentPayments: any[] = await db
      .select()
      .from(payments)
      .where(
        and(eq(payments.tenantId, tenantId), eq(payments.memberId, member.id))
      )
      .limit(20);

    const bookings: any[] = await db
      .select()
      .from(classBookings)
      .where(
        and(
          eq(classBookings.tenantId, tenantId),
          eq(classBookings.memberId, member.id)
        )
      )
      .limit(20);

    const classes: any[] = await db
      .select()
      .from(fitnessClasses)
      .where(eq(fitnessClasses.tenantId, tenantId));

    const classMap = new Map(classes.map((c) => [c.id, c]));
    const enrichedBookings = bookings.map((b) => ({
      ...b,
      classTitle:
        classMap.get(b.classId)?.title ||
        classMap.get(b.classId)?.name ||
        "Fitness Class",
      startsAt:
        classMap.get(b.classId)?.startsAt ||
        classMap.get(b.classId)?.startTime ||
        null,
    }));

    const requests = await db
      .select()
      .from(memberLifecycleRequests)
      .where(
        and(
          eq(memberLifecycleRequests.tenantId, tenantId),
          eq(memberLifecycleRequests.memberId, member.id)
        )
      )
      .orderBy(desc(memberLifecycleRequests.createdAt))
      .limit(20);

    const notifications = await db
      .select()
      .from(notificationDispatchLogs)
      .where(eq(notificationDispatchLogs.tenantId, tenantId))
      .orderBy(desc(notificationDispatchLogs.createdAt))
      .limit(15);

    return {
      member,
      memberOptions,
      isStaffPreview,
      activeMembership,
      memberships: allMemberships,
      attendanceCount: recentAttendance.length,
      recentAttendance,
      recentPayments,
      bookings: enrichedBookings,
      requests,
      notifications,
    };
  }

  async updateContact(
    auth: AuthContext,
    input: UpdateMemberContactInput,
    ipAddress?: string,
    requestedMemberId?: string
  ) {
    const tenantId = auth.tenantId!;
    const { member } = await this.resolveMemberForUser(auth, requestedMemberId);
    if (!member) {
      throw new NotFoundError("Member profile not found");
    }

    const patch: Record<string, unknown> = {};
    if (input.phone !== undefined) patch.phone = input.phone;
    if (input.email !== undefined) patch.email = input.email;
    if (input.address !== undefined) patch.address = input.address;
    if (input.emergencyContactName !== undefined) {
      patch.emergencyContactName = input.emergencyContactName;
    }
    if (input.emergencyContactPhone !== undefined) {
      patch.emergencyContactPhone = input.emergencyContactPhone;
    }

    if (Object.keys(patch).length === 0) {
      throw new BadRequestError("No permitted contact fields provided");
    }

    const [updated] = await db
      .update(members)
      .set(patch as any)
      .where(and(eq(members.id, member.id), eq(members.tenantId, tenantId)))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: member.branchId ?? null,
      userId: auth.userId,
      action: "member_portal.contact_updated",
      resourceType: "member",
      resourceId: member.id,
      ipAddress,
      afterValues: patch,
    });

    return updated;
  }

  async submitLifecycleRequest(
    auth: AuthContext,
    input: CreateLifecycleRequestInput,
    ipAddress?: string,
    requestedMemberId?: string
  ) {
    const tenantId = auth.tenantId!;
    const { member } = await this.resolveMemberForUser(auth, requestedMemberId);
    if (!member) {
      throw new NotFoundError("Member profile not found");
    }

    const [created] = await db
      .insert(memberLifecycleRequests)
      .values({
        tenantId,
        branchId: member.branchId ?? null,
        memberId: member.id,
        requestType: input.requestType,
        status: "pending",
        reason: input.reason,
        requestedStartDate: input.requestedStartDate
          ? new Date(input.requestedStartDate)
          : null,
        requestedEndDate: input.requestedEndDate
          ? new Date(input.requestedEndDate)
          : null,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: member.branchId ?? null,
      userId: auth.userId,
      action: `member_portal.${input.requestType}_requested`,
      resourceType: "member_lifecycle_request",
      resourceId: created.id,
      ipAddress,
      afterValues: {
        requestType: created.requestType,
        status: created.status,
      },
    });

    return created;
  }
}

export const memberPortalService = new MemberPortalService();