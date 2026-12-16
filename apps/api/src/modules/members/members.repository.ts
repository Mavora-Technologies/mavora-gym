import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, DbClient } from "../../db";
import {
  members,
  branches,
  memberEmergencyContacts,
  memberDocuments,
  memberNotes,
  memberships,
  membershipPlans,
  payments,
  sales,
  attendanceRecords,
  classBookings,
  fitnessClasses,
  auditLogs,
  users,
} from "../../db/schema";

export class MembersRepository {
  async list(params: {
    tenantId: string;
    scopedBranchIds: string[] | null;
    search?: string;
    status?: "active" | "expired" | "frozen" | "suspended" | "cancelled" | "pending" | "archived";
    page: number;
    limit: number;
  }) {
    const conditions = [eq(members.tenantId, params.tenantId)];

    if (params.scopedBranchIds !== null) {
      if (params.scopedBranchIds.length === 0) {
        return { items: [], total: 0 };
      }
      conditions.push(inArray(members.branchId, params.scopedBranchIds));
    }

    if (params.status) {
      conditions.push(eq(members.status, params.status));
    } else {
      // Hide archived members by default unless explicitly filtered
      conditions.push(sql`${members.status} <> 'archived'`);
    }

    if (params.search) {
      const pattern = `%${params.search}%`;
      conditions.push(
        or(
          ilike(members.firstName, pattern),
          ilike(members.lastName, pattern),
          ilike(sql`${members.firstName} || ' ' || ${members.lastName}`, pattern),
          ilike(members.memberNumber, pattern),
          ilike(members.phone, pattern),
          ilike(members.email, pattern),
          eq(members.qrToken, params.search)
        )!
      );
    }

    const whereClause = and(...conditions);
    const offset = (params.page - 1) * params.limit;

    const [items, countRows] = await Promise.all([
      db
        .select({
          id: members.id,
          branchId: members.branchId,
          branchName: branches.name,
          branchCode: branches.code,
          memberNumber: members.memberNumber,
          firstName: members.firstName,
          lastName: members.lastName,
          phone: members.phone,
          email: members.email,
          gender: members.gender,
          status: members.status,
          photoUrl: members.photoUrl,
          registeredAt: members.registeredAt,
        })
        .from(members)
        .innerJoin(
          branches,
          and(eq(members.branchId, branches.id), eq(branches.tenantId, params.tenantId))
        )
        .where(whereClause)
        .orderBy(desc(members.registeredAt))
        .limit(params.limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(members)
        .where(whereClause),
    ]);

    return { items, total: countRows[0]?.count ?? 0 };
  }

  async findById(tenantId: string, memberId: string, client: DbClient = db) {
    const [row] = await client
      .select()
      .from(members)
      .where(and(eq(members.tenantId, tenantId), eq(members.id, memberId)))
      .limit(1);
    return row ?? null;
  }

  async getFullProfile(params: {
    tenantId: string;
    memberId: string;
    canViewSensitive: boolean;
    canViewAuditLogs: boolean;
  }) {
    const { tenantId, memberId, canViewSensitive, canViewAuditLogs } = params;

    const [memberRow] = await db
      .select({
        member: members,
        branchName: branches.name,
        branchCode: branches.code,
      })
      .from(members)
      .innerJoin(
        branches,
        and(eq(members.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .where(and(eq(members.tenantId, tenantId), eq(members.id, memberId)))
      .limit(1);

    if (!memberRow) return null;

    const [
      emergencyContacts,
      membershipHistory,
      paymentHistory,
      purchaseHistory,
      attendanceHistory,
      bookingsHistory,
      documents,
      notes,
      auditHistory,
    ] = await Promise.all([
      db
        .select()
        .from(memberEmergencyContacts)
        .where(
          and(
            eq(memberEmergencyContacts.tenantId, tenantId),
            eq(memberEmergencyContacts.memberId, memberId)
          )
        )
        .orderBy(desc(memberEmergencyContacts.isPrimary)),

      db
        .select({
          id: memberships.id,
          planName: membershipPlans.name,
          planType: membershipPlans.planType,
          startDate: memberships.startDate,
          endDate: memberships.endDate,
          pricePaidCents: memberships.pricePaidCents,
          status: memberships.status,
          autoRenew: memberships.autoRenew,
          createdAt: memberships.createdAt,
        })
        .from(memberships)
        .innerJoin(
          membershipPlans,
          and(eq(memberships.planId, membershipPlans.id), eq(membershipPlans.tenantId, tenantId))
        )
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.memberId, memberId)))
        .orderBy(desc(memberships.createdAt)),

      db
        .select({
          id: payments.id,
          saleId: payments.saleId,
          method: payments.method,
          amountCents: payments.amountCents,
          providerReference: payments.providerReference,
          status: payments.status,
          confirmedAt: payments.confirmedAt,
          createdAt: payments.createdAt,
        })
        .from(payments)
        .where(and(eq(payments.tenantId, tenantId), eq(payments.memberId, memberId)))
        .orderBy(desc(payments.createdAt))
        .limit(50),

      db
        .select({
          id: sales.id,
          receiptNumber: sales.receiptNumber,
          revenueCategory: sales.revenueCategory,
          totalCents: sales.totalCents,
          paidCents: sales.paidCents,
          balanceDueCents: sales.balanceDueCents,
          status: sales.status,
          soldAt: sales.soldAt,
        })
        .from(sales)
        .where(and(eq(sales.tenantId, tenantId), eq(sales.memberId, memberId)))
        .orderBy(desc(sales.soldAt))
        .limit(50),

      db
        .select({
          id: attendanceRecords.id,
          branchId: attendanceRecords.branchId,
          checkInMethod: attendanceRecords.checkInMethod,
          checkedInAt: attendanceRecords.checkedInAt,
          checkedOutAt: attendanceRecords.checkedOutAt,
          overrideReason: attendanceRecords.overrideReason,
        })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.tenantId, tenantId),
            eq(attendanceRecords.memberId, memberId)
          )
        )
        .orderBy(desc(attendanceRecords.checkedInAt))
        .limit(50),

      db
        .select({
          id: classBookings.id,
          className: fitnessClasses.name,
          category: fitnessClasses.category,
          scheduledStart: fitnessClasses.scheduledStart,
          status: classBookings.status,
          bookedAt: classBookings.bookedAt,
        })
        .from(classBookings)
        .innerJoin(
          fitnessClasses,
          and(eq(classBookings.classId, fitnessClasses.id), eq(fitnessClasses.tenantId, tenantId))
        )
        .where(
          and(eq(classBookings.tenantId, tenantId), eq(classBookings.memberId, memberId))
        )
        .orderBy(desc(fitnessClasses.scheduledStart))
        .limit(50),

      db
        .select()
        .from(memberDocuments)
        .where(
          and(eq(memberDocuments.tenantId, tenantId), eq(memberDocuments.memberId, memberId))
        )
        .orderBy(desc(memberDocuments.createdAt)),

      db
        .select({
          id: memberNotes.id,
          category: memberNotes.category,
          content: memberNotes.content,
          isRestricted: memberNotes.isRestricted,
          createdAt: memberNotes.createdAt,
          authorName: sql<string | null>`CASE WHEN ${users.id} IS NOT NULL THEN ${users.firstName} || ' ' || ${users.lastName} ELSE NULL END`,
        })
        .from(memberNotes)
        .leftJoin(users, eq(memberNotes.authorUserId, users.id))
        .where(
          and(
            eq(memberNotes.tenantId, tenantId),
            eq(memberNotes.memberId, memberId),
            canViewSensitive ? undefined : eq(memberNotes.isRestricted, false)
          )
        )
        .orderBy(desc(memberNotes.createdAt)),

      canViewAuditLogs
        ? db
            .select({
              id: auditLogs.id,
              action: auditLogs.action,
              resourceType: auditLogs.resourceType,
              reason: auditLogs.reason,
              createdAt: auditLogs.createdAt,
              actorName: sql<string | null>`CASE WHEN ${users.id} IS NOT NULL THEN ${users.firstName} || ' ' || ${users.lastName} ELSE NULL END`,
            })
            .from(auditLogs)
            .leftJoin(users, eq(auditLogs.userId, users.id))
            .where(
              and(eq(auditLogs.tenantId, tenantId), eq(auditLogs.resourceId, memberId))
            )
            .orderBy(desc(auditLogs.createdAt))
            .limit(40)
        : Promise.resolve([]),
    ]);

    const outstandingBalanceCents = purchaseHistory
      .filter((s) => s.status === "pending" || s.status === "partial")
      .reduce((sum, s) => sum + s.balanceDueCents, 0);

    const sanitizedMember = {
      ...memberRow.member,
      medicalNotes: canViewSensitive ? memberRow.member.medicalNotes : null,
      safetyNotes: canViewSensitive ? memberRow.member.safetyNotes : null,
      branchName: memberRow.branchName,
      branchCode: memberRow.branchCode,
    };

    return {
      member: sanitizedMember,
      summary: {
        currentSubscription: membershipHistory[0] ?? null,
        outstandingBalance: outstandingBalanceCents / 100,
        totalVisits: attendanceHistory.length,
        lastAttendanceAt: attendanceHistory[0]?.checkedInAt ?? null,
        upcomingBookingsCount: bookingsHistory.filter(
          (b) => b.status === "confirmed" && new Date(b.scheduledStart) >= new Date()
        ).length,
      },
      emergencyContacts,
      membershipHistory,
      paymentHistory,
      purchaseHistory,
      attendanceHistory,
      bookingsHistory,
      documents,
      notes,
      auditHistory,
      // Connected tabs populated in Phases 6 & 12 (returned empty from DB until implemented, never mocked)
      trainerAssignments: [],
      workoutPlans: [],
      fitnessAssessments: [],
      notifications: [],
    };
  }
}

export const membersRepository = new MembersRepository();