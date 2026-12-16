import crypto from "crypto";
import { and, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  branches,
  members,
  trainers,
  trainerAvailability,
  trainerMemberAssignments,
  trainingPackages,
  trainingSessions,
  trainerCommissions,
  exercises,
  workoutPlans,
  workoutPlanExercises,
  fitnessAssessments,
  sales,
  saleItems,
  payments,
  users,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { z } from "zod";
import {
  createTrainerSchema,
  updateTrainerSchema,
  setTrainerAvailabilitySchema,
  assignTrainerSchema,
  createPtPackageSchema,
  schedulePtSessionSchema,
  updatePtSessionStatusSchema,
  createExerciseSchema,
  createWorkoutPlanSchema,
  createFitnessAssessmentSchema,
} from "./fitness.validation";

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

function generateReceiptNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `FBM-PT-${datePart}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export class FitnessService {
  private isPrivilegedManager(auth: AuthContext): boolean {
    return (
      auth.roleSlugs.includes("gym_owner") ||
      auth.roleSlugs.includes("gym_administrator") ||
      auth.roleSlugs.includes("general_manager") ||
      auth.roleSlugs.includes("branch_manager") ||
      auth.roleSlugs.includes("head_trainer") ||
      auth.permissions.has("trainers.manage")
    );
  }

  private async resolveAuthorizedBranch(auth: AuthContext, requestedBranchId?: string): Promise<string> {
    const tenantId = auth.tenantId!;
    const isOwner =
      auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
    const targetBranchId = requestedBranchId || auth.activeBranchId || auth.allowedBranchIds[0];

    if (!targetBranchId) {
      throw new BadRequestError("Branch selection is required");
    }

    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, targetBranchId)))
      .limit(1);

    if (!branch) {
      throw new ForbiddenError("Branch does not belong to your organization");
    }
    if (!isOwner && !auth.allowedBranchIds.includes(branch.id)) {
      throw new ForbiddenError("You are not authorized for this branch");
    }
    return branch.id;
  }

  private async assertMemberAccess(auth: AuthContext, memberId: string) {
    const tenantId = auth.tenantId!;
    const [member] = await db
      .select()
      .from(members)
      .where(and(eq(members.tenantId, tenantId), eq(members.id, memberId)))
      .limit(1);

    if (!member) throw new NotFoundError("Member not found");

    if (this.isPrivilegedManager(auth) || auth.permissions.has("members.view")) {
      return member;
    }

    const [trainerProfile] = await db
      .select({ id: trainers.id })
      .from(trainers)
      .where(and(eq(trainers.tenantId, tenantId), eq(trainers.userId, auth.userId)))
      .limit(1);

    if (!trainerProfile) {
      throw new ForbiddenError("You are not authorized to access this member's fitness records");
    }

    const [assignment] = await db
      .select({ id: trainerMemberAssignments.id })
      .from(trainerMemberAssignments)
      .where(
        and(
          eq(trainerMemberAssignments.tenantId, tenantId),
          eq(trainerMemberAssignments.trainerId, trainerProfile.id),
          eq(trainerMemberAssignments.memberId, memberId),
          eq(trainerMemberAssignments.status, "active")
        )
      )
      .limit(1);

    if (!assignment) {
      throw new ForbiddenError("Trainers can only access members assigned to them");
    }

    return member;
  }

  // ================= 1. TRAINERS & AVAILABILITY =================

  async listTrainers(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(trainers.tenantId, tenantId)];

    const targetBranch = branchId || auth.activeBranchId || undefined;
    if (targetBranch) {
      const validId = await this.resolveAuthorizedBranch(auth, targetBranch);
      conditions.push(eq(trainers.branchId, validId));
    }

    const rows = await db
      .select({
        trainer: trainers,
        branchName: branches.name,
        branchCode: branches.code,
      })
      .from(trainers)
      .innerJoin(
        branches,
        and(eq(trainers.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .where(and(...conditions))
      .orderBy(desc(trainers.createdAt));

    const [availRows, assignCounts, sessionCounts, commTotals] = await Promise.all([
      db.select().from(trainerAvailability).where(eq(trainerAvailability.tenantId, tenantId)),
      db
        .select({
          trainerId: trainerMemberAssignments.trainerId,
          count: sql<number>`count(*)::int`,
        })
        .from(trainerMemberAssignments)
        .where(
          and(
            eq(trainerMemberAssignments.tenantId, tenantId),
            eq(trainerMemberAssignments.status, "active")
          )
        )
        .groupBy(trainerMemberAssignments.trainerId),
      db
        .select({
          trainerId: trainingSessions.trainerId,
          completed: sql<number>`COUNT(*) FILTER (WHERE ${trainingSessions.status} = 'completed')::int`,
          scheduled: sql<number>`COUNT(*) FILTER (WHERE ${trainingSessions.status} = 'scheduled')::int`,
        })
        .from(trainingSessions)
        .where(eq(trainingSessions.tenantId, tenantId))
        .groupBy(trainingSessions.trainerId),
      db
        .select({
          trainerId: trainerCommissions.trainerId,
          pendingCents: sql<number>`COALESCE(SUM(${trainerCommissions.commissionAmountCents}) FILTER (WHERE ${trainerCommissions.status} = 'pending'), 0)::bigint`,
          approvedCents: sql<number>`COALESCE(SUM(${trainerCommissions.commissionAmountCents}) FILTER (WHERE ${trainerCommissions.status} IN ('approved', 'paid')), 0)::bigint`,
        })
        .from(trainerCommissions)
        .where(eq(trainerCommissions.tenantId, tenantId))
        .groupBy(trainerCommissions.trainerId),
    ]);

    const activeClientMap = new Map(assignCounts.map((r) => [r.trainerId, r.count]));
    const sessionMap = new Map(sessionCounts.map((r) => [r.trainerId, r]));
    const commMap = new Map(commTotals.map((r) => [r.trainerId, r]));

    return rows.map(({ trainer, branchName, branchCode }) => ({
      ...trainer,
      branchName,
      branchCode,
      hourlyRate: trainer.hourlyRateCents / 100,
      activeClientsCount: activeClientMap.get(trainer.id) ?? 0,
      completedSessionsCount: sessionMap.get(trainer.id)?.completed ?? 0,
      upcomingSessionsCount: sessionMap.get(trainer.id)?.scheduled ?? 0,
      pendingCommission: Number(commMap.get(trainer.id)?.pendingCents ?? 0) / 100,
      approvedCommission: Number(commMap.get(trainer.id)?.approvedCents ?? 0) / 100,
      availability: availRows.filter((a) => a.trainerId === trainer.id),
    }));
  }

  async createTrainer(
    auth: AuthContext,
    input: z.infer<typeof createTrainerSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    if (input.userId) {
      const [staffUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.tenantId, tenantId), eq(users.id, input.userId)))
        .limit(1);
      if (!staffUser) {
        throw new BadRequestError("Linked staff user does not belong to this organization");
      }
    }

    const trainerCode =
      input.trainerCode?.toUpperCase() ||
      `TRN-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const [created] = await db
      .insert(trainers)
      .values({
        tenantId,
        branchId,
        userId: input.userId || null,
        trainerCode,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        email: input.email ? input.email.toLowerCase() : null,
        specializations: input.specializations ?? null,
        employmentType: input.employmentType,
        hourlyRateCents: toCents(input.hourlyRate),
        commissionPercent: input.commissionPercent,
        status: "active",
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "trainer.created",
      resourceType: "trainer",
      resourceId: created.id,
      ipAddress,
      afterValues: {
        trainerCode: created.trainerCode,
        name: `${created.firstName} ${created.lastName}`,
        commissionPercent: created.commissionPercent,
      },
    });

    return created;
  }

  async updateTrainer(
    auth: AuthContext,
    trainerId: string,
    input: z.infer<typeof updateTrainerSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(trainers)
      .where(and(eq(trainers.tenantId, tenantId), eq(trainers.id, trainerId)))
      .limit(1);
    if (!existing) throw new NotFoundError("Trainer not found");

    const [updated] = await db
      .update(trainers)
      .set({
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email ? input.email.toLowerCase() : null } : {}),
        ...(input.specializations !== undefined ? { specializations: input.specializations } : {}),
        ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
        ...(input.hourlyRate !== undefined ? { hourlyRateCents: toCents(input.hourlyRate) } : {}),
        ...(input.commissionPercent !== undefined ? { commissionPercent: input.commissionPercent } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(trainers.tenantId, tenantId), eq(trainers.id, trainerId)))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: "trainer.updated",
      resourceType: "trainer",
      resourceId: trainerId,
      ipAddress,
      beforeValues: { status: existing.status, commissionPercent: existing.commissionPercent },
      afterValues: { status: updated.status, commissionPercent: updated.commissionPercent },
    });

    return updated;
  }

  async setAvailability(
    auth: AuthContext,
    trainerId: string,
    input: z.infer<typeof setTrainerAvailabilitySchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [trainer] = await db
      .select()
      .from(trainers)
      .where(and(eq(trainers.tenantId, tenantId), eq(trainers.id, trainerId)))
      .limit(1);
    if (!trainer) throw new NotFoundError("Trainer not found");

    for (const slot of input.slots) {
      if (slot.endTime <= slot.startTime) {
        throw new BadRequestError(`End time must be after start time for ${slot.dayOfWeek}`);
      }
    }

    return db.transaction(async (tx) => {
      for (const slot of input.slots) {
        await tx
          .insert(trainerAvailability)
          .values({
            tenantId,
            branchId: trainer.branchId,
            trainerId: trainer.id,
            dayOfWeek: slot.dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
            isAvailable: slot.isAvailable,
          })
          .onConflictDoUpdate({
            target: [
              trainerAvailability.tenantId,
              trainerAvailability.trainerId,
              trainerAvailability.dayOfWeek,
            ],
            set: {
              startTime: slot.startTime,
              endTime: slot.endTime,
              isAvailable: slot.isAvailable,
            },
          });
      }

      await recordAuditLog(
        {
          tenantId,
          branchId: trainer.branchId,
          userId: auth.userId,
          action: "trainer.availability_updated",
          resourceType: "trainer",
          resourceId: trainerId,
          ipAddress,
          afterValues: { slotsCount: input.slots.length },
        },
        tx
      );

      return tx
        .select()
        .from(trainerAvailability)
        .where(
          and(
            eq(trainerAvailability.tenantId, tenantId),
            eq(trainerAvailability.trainerId, trainerId)
          )
        );
    });
  }

  // ================= 2. CLIENT ASSIGNMENTS =================

  async listAssignments(auth: AuthContext, filters: { trainerId?: string; memberId?: string }) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(trainerMemberAssignments.tenantId, tenantId)];

    if (!this.isPrivilegedManager(auth)) {
      const [meTrainer] = await db
        .select({ id: trainers.id })
        .from(trainers)
        .where(and(eq(trainers.tenantId, tenantId), eq(trainers.userId, auth.userId)))
        .limit(1);
      if (!meTrainer) return [];
      conditions.push(eq(trainerMemberAssignments.trainerId, meTrainer.id));
    } else if (filters.trainerId) {
      conditions.push(eq(trainerMemberAssignments.trainerId, filters.trainerId));
    }

    if (filters.memberId) {
      conditions.push(eq(trainerMemberAssignments.memberId, filters.memberId));
    }

    return db
      .select({
        id: trainerMemberAssignments.id,
        trainerId: trainers.id,
        trainerName: sql<string>`${trainers.firstName} || ' ' || ${trainers.lastName}`,
        trainerCode: trainers.trainerCode,
        memberId: members.id,
        memberName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
        memberNumber: members.memberNumber,
        goalSummary: trainerMemberAssignments.goalSummary,
        status: trainerMemberAssignments.status,
        assignedAt: trainerMemberAssignments.assignedAt,
      })
      .from(trainerMemberAssignments)
      .innerJoin(
        trainers,
        and(eq(trainerMemberAssignments.trainerId, trainers.id), eq(trainers.tenantId, tenantId))
      )
      .innerJoin(
        members,
        and(eq(trainerMemberAssignments.memberId, members.id), eq(members.tenantId, tenantId))
      )
      .where(and(...conditions))
      .orderBy(desc(trainerMemberAssignments.assignedAt));
  }

  async assignTrainer(
    auth: AuthContext,
    input: z.infer<typeof assignTrainerSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [[trainer], [member]] = await Promise.all([
        tx
          .select()
          .from(trainers)
          .where(and(eq(trainers.tenantId, tenantId), eq(trainers.id, input.trainerId)))
          .limit(1),
        tx
          .select()
          .from(members)
          .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberId)))
          .limit(1),
      ]);

      if (!trainer || trainer.status !== "active") {
        throw new NotFoundError("Active trainer not found in this organization");
      }
      if (!member || member.status === "archived") {
        throw new NotFoundError("Active member not found in this organization");
      }

      const [existingActive] = await tx
        .select({ id: trainerMemberAssignments.id })
        .from(trainerMemberAssignments)
        .where(
          and(
            eq(trainerMemberAssignments.tenantId, tenantId),
            eq(trainerMemberAssignments.trainerId, trainer.id),
            eq(trainerMemberAssignments.memberId, member.id),
            eq(trainerMemberAssignments.status, "active")
          )
        )
        .limit(1);

      if (existingActive) {
        throw new ConflictError("This trainer is already actively assigned to this member");
      }

      const [assignment] = await tx
        .insert(trainerMemberAssignments)
        .values({
          tenantId,
          branchId: member.branchId,
          trainerId: trainer.id,
          memberId: member.id,
          assignedByUserId: auth.userId,
          goalSummary: input.goalSummary ?? null,
          status: "active",
        })
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: member.branchId,
          userId: auth.userId,
          action: "trainer.member_assigned",
          resourceType: "trainer_assignment",
          resourceId: assignment.id,
          ipAddress,
          afterValues: {
            trainerId: trainer.id,
            trainerName: `${trainer.firstName} ${trainer.lastName}`,
            memberId: member.id,
            memberNumber: member.memberNumber,
          },
        },
        tx
      );

      return assignment;
    });
  }

  // ================= 3. PT PACKAGES, CONFLICT-CHECKED SESSIONS & COMMISSIONS =================

  async listPtPackages(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(trainingPackages.tenantId, tenantId)];

    const targetBranch = branchId || auth.activeBranchId || undefined;
    if (targetBranch) {
      const validId = await this.resolveAuthorizedBranch(auth, targetBranch);
      conditions.push(eq(trainingPackages.branchId, validId));
    }

    const rows = await db
      .select({
        pkg: trainingPackages,
        memberName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
        memberNumber: members.memberNumber,
        trainerName: sql<string>`${trainers.firstName} || ' ' || ${trainers.lastName}`,
      })
      .from(trainingPackages)
      .innerJoin(
        members,
        and(eq(trainingPackages.memberId, members.id), eq(members.tenantId, tenantId))
      )
      .innerJoin(
        trainers,
        and(eq(trainingPackages.trainerId, trainers.id), eq(trainers.tenantId, tenantId))
      )
      .where(and(...conditions))
      .orderBy(desc(trainingPackages.createdAt));

    return rows.map(({ pkg, memberName, memberNumber, trainerName }) => ({
      ...pkg,
      price: pkg.priceCents / 100,
      remainingSessions: Math.max(0, pkg.totalSessions - pkg.completedSessions),
      memberName,
      memberNumber,
      trainerName,
    }));
  }

  async createPtPackage(
    auth: AuthContext,
    input: z.infer<typeof createPtPackageSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [[member], [trainer]] = await Promise.all([
        tx
          .select()
          .from(members)
          .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberId)))
          .limit(1),
        tx
          .select()
          .from(trainers)
          .where(and(eq(trainers.tenantId, tenantId), eq(trainers.id, input.trainerId)))
          .limit(1),
      ]);

      if (!member) throw new NotFoundError("Member not found");
      if (!trainer || trainer.status !== "active") throw new NotFoundError("Active trainer not found");

      const priceCents = toCents(input.price);
      let confirmedPaidCents = 0;

      if (input.payment?.confirmImmediately) {
        if (!auth.permissions.has("pos.sell")) {
          throw new ForbiddenError("pos.sell permission required to confirm package payment");
        }
        if (input.payment.method === "mpesa" && !input.payment.providerReference) {
          throw new BadRequestError("M-Pesa payment requires a verified transaction reference");
        }
        confirmedPaidCents = Math.min(priceCents, toCents(input.payment.amount));
      }

      const isPaid = confirmedPaidCents >= priceCents;
      const balanceDueCents = Math.max(0, priceCents - confirmedPaidCents);

      const [sale] = await tx
        .insert(sales)
        .values({
          tenantId,
          branchId: member.branchId,
          memberId: member.id,
          cashierId: auth.userId,
          receiptNumber: generateReceiptNumber(),
          revenueCategory: "personal_training",
          subtotalCents: priceCents,
          discountCents: 0,
          taxCents: 0,
          totalCents: priceCents,
          paidCents: confirmedPaidCents,
          balanceDueCents,
          status: isPaid ? "paid" : confirmedPaidCents > 0 ? "partial" : "pending",
        })
        .returning();

      await tx.insert(saleItems).values({
        tenantId,
        saleId: sale.id,
        description: `PT Package: ${input.packageName} (${input.totalSessions} sessions)`,
        quantity: 1,
        unitPriceCents: priceCents,
        totalCents: priceCents,
      });

      if (input.payment) {
        await tx.insert(payments).values({
          tenantId,
          branchId: member.branchId,
          saleId: sale.id,
          memberId: member.id,
          method: input.payment.method,
          amountCents: toCents(input.payment.amount),
          providerReference: input.payment.providerReference ?? null,
          status: input.payment.confirmImmediately ? "confirmed" : "pending",
          confirmedAt: input.payment.confirmImmediately ? new Date() : null,
        });
      }

      const expiresAt = new Date(Date.now() + input.durationDays * 24 * 60 * 60 * 1000);
      const [pkg] = await tx
        .insert(trainingPackages)
        .values({
          tenantId,
          branchId: member.branchId,
          memberId: member.id,
          trainerId: trainer.id,
          saleId: sale.id,
          packageName: input.packageName,
          totalSessions: input.totalSessions,
          completedSessions: 0,
          priceCents,
          paymentStatus: isPaid ? "paid" : confirmedPaidCents > 0 ? "partial" : "unpaid",
          status: isPaid ? "active" : "pending",
          expiresAt,
        })
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: member.branchId,
          userId: auth.userId,
          action: "pt_package.created",
          resourceType: "training_package",
          resourceId: pkg.id,
          ipAddress,
          afterValues: {
            packageName: pkg.packageName,
            totalSessions: pkg.totalSessions,
            priceCents,
            status: pkg.status,
          },
        },
        tx
      );

      return { package: pkg, sale };
    });
  }

  async listSessions(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(trainingSessions.tenantId, tenantId)];

    const targetBranch = branchId || auth.activeBranchId || undefined;
    if (targetBranch) {
      const validId = await this.resolveAuthorizedBranch(auth, targetBranch);
      conditions.push(eq(trainingSessions.branchId, validId));
    }

    const rows = await db
      .select({
        session: trainingSessions,
        memberName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
        memberNumber: members.memberNumber,
        trainerName: sql<string>`${trainers.firstName} || ' ' || ${trainers.lastName}`,
      })
      .from(trainingSessions)
      .innerJoin(
        members,
        and(eq(trainingSessions.memberId, members.id), eq(members.tenantId, tenantId))
      )
      .innerJoin(
        trainers,
        and(eq(trainingSessions.trainerId, trainers.id), eq(trainers.tenantId, tenantId))
      )
      .where(and(...conditions))
      .orderBy(desc(trainingSessions.scheduledStart))
      .limit(100);

    return rows.map(({ session, memberName, memberNumber, trainerName }) => ({
      ...session,
      fee: session.feeCents / 100,
      memberName,
      memberNumber,
      trainerName,
    }));
  }

  async scheduleSession(
    auth: AuthContext,
    input: z.infer<typeof schedulePtSessionSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const start = new Date(input.scheduledStart);
    const end = new Date(input.scheduledEnd);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestError("Session end time must be after start time");
    }

    return db.transaction(async (tx) => {
      const [[trainer], [member]] = await Promise.all([
        tx
          .select()
          .from(trainers)
          .where(and(eq(trainers.tenantId, tenantId), eq(trainers.id, input.trainerId)))
          .limit(1),
        tx
          .select()
          .from(members)
          .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberId)))
          .limit(1),
      ]);

      if (!trainer || trainer.status !== "active") {
        throw new NotFoundError("Active trainer not found");
      }
      if (!member || member.status === "archived") {
        throw new NotFoundError("Member not found");
      }

      let derivedFeeCents = toCents(input.fee);

      if (input.packageId) {
        const [pkg] = await tx
          .select()
          .from(trainingPackages)
          .where(
            and(
              eq(trainingPackages.tenantId, tenantId),
              eq(trainingPackages.id, input.packageId),
              eq(trainingPackages.memberId, member.id)
            )
          )
          .limit(1);

        if (!pkg || pkg.status !== "active") {
          throw new BadRequestError("Selected PT package is not active or paid");
        }
        if (pkg.completedSessions >= pkg.totalSessions) {
          throw new BadRequestError("All sessions in this PT package have already been used");
        }
        derivedFeeCents = Math.round(pkg.priceCents / pkg.totalSessions);
      }

      const [trainerConflict] = await tx
        .select({ id: trainingSessions.id })
        .from(trainingSessions)
        .where(
          and(
            eq(trainingSessions.tenantId, tenantId),
            eq(trainingSessions.trainerId, trainer.id),
            eq(trainingSessions.status, "scheduled"),
            lt(trainingSessions.scheduledStart, end),
            gt(trainingSessions.scheduledEnd, start)
          )
        )
        .limit(1);

      if (trainerConflict) {
        throw new ConflictError(
          `Trainer ${trainer.firstName} ${trainer.lastName} already has an overlapping session booked`
        );
      }

      const [memberConflict] = await tx
        .select({ id: trainingSessions.id })
        .from(trainingSessions)
        .where(
          and(
            eq(trainingSessions.tenantId, tenantId),
            eq(trainingSessions.memberId, member.id),
            eq(trainingSessions.status, "scheduled"),
            lt(trainingSessions.scheduledStart, end),
            gt(trainingSessions.scheduledEnd, start)
          )
        )
        .limit(1);

      if (memberConflict) {
        throw new ConflictError("Member already has another overlapping PT session scheduled");
      }

      const [session] = await tx
        .insert(trainingSessions)
        .values({
          tenantId,
          branchId: trainer.branchId,
          trainerId: trainer.id,
          memberId: member.id,
          packageId: input.packageId || null,
          sessionType: input.packageId ? "package_session" : input.sessionType,
          scheduledStart: start,
          scheduledEnd: end,
          feeCents: derivedFeeCents,
          status: "scheduled",
          notes: input.notes ?? null,
        })
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: trainer.branchId,
          userId: auth.userId,
          action: "pt_session.scheduled",
          resourceType: "training_session",
          resourceId: session.id,
          ipAddress,
          afterValues: {
            trainerId: trainer.id,
            memberId: member.id,
            scheduledStart: start.toISOString(),
          },
        },
        tx
      );

      return session;
    });
  }

  async updateSessionStatus(
    auth: AuthContext,
    sessionId: string,
    input: z.infer<typeof updatePtSessionStatusSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [session] = await tx
        .select()
        .from(trainingSessions)
        .where(and(eq(trainingSessions.tenantId, tenantId), eq(trainingSessions.id, sessionId)))
        .limit(1);

      if (!session) throw new NotFoundError("Training session not found");
      if (session.status !== "scheduled") {
        throw new BadRequestError(`Session is already marked as ${session.status}`);
      }

      const now = new Date();
      const [updated] = await tx
        .update(trainingSessions)
        .set({
          status: input.status,
          completedAt: input.status === "completed" ? now : null,
          notes: input.notes ?? session.notes,
          updatedAt: now,
        })
        .where(and(eq(trainingSessions.tenantId, tenantId), eq(trainingSessions.id, sessionId)))
        .returning();

      let generatedCommission = null;

      if (input.status === "completed") {
        let eligibleBasisCents = session.feeCents;

        if (session.packageId) {
          const [pkg] = await tx
            .select()
            .from(trainingPackages)
            .where(
              and(
                eq(trainingPackages.tenantId, tenantId),
                eq(trainingPackages.id, session.packageId)
              )
            )
            .limit(1);

          if (pkg) {
            const nextCompleted = Math.min(pkg.totalSessions, pkg.completedSessions + 1);
            await tx
              .update(trainingPackages)
              .set({
                completedSessions: nextCompleted,
                status: nextCompleted >= pkg.totalSessions ? "completed" : pkg.status,
                updatedAt: now,
              })
              .where(and(eq(trainingPackages.tenantId, tenantId), eq(trainingPackages.id, pkg.id)));

            eligibleBasisCents =
              pkg.paymentStatus === "paid"
                ? Math.round(pkg.priceCents / Math.max(1, pkg.totalSessions))
                : 0;
          }
        }

        if (eligibleBasisCents > 0) {
          const [trainer] = await tx
            .select()
            .from(trainers)
            .where(and(eq(trainers.tenantId, tenantId), eq(trainers.id, session.trainerId)))
            .limit(1);

          if (trainer && trainer.commissionPercent > 0) {
            const commCents = Math.round(
              (eligibleBasisCents * trainer.commissionPercent) / 100
            );
            if (commCents > 0) {
              const [comm] = await tx
                .insert(trainerCommissions)
                .values({
                  tenantId,
                  branchId: session.branchId,
                  trainerId: trainer.id,
                  sessionId: session.id,
                  packageId: session.packageId,
                  sourceType: session.packageId ? "pt_package" : "pt_session",
                  basisAmountCents: eligibleBasisCents,
                  commissionRatePercent: trainer.commissionPercent,
                  commissionAmountCents: commCents,
                  status: "pending",
                })
                .returning();
              generatedCommission = comm;
            }
          }
        }
      }

      await recordAuditLog(
        {
          tenantId,
          branchId: session.branchId,
          userId: auth.userId,
          action: `pt_session.${input.status}`,
          resourceType: "training_session",
          resourceId: sessionId,
          ipAddress,
          afterValues: {
            status: input.status,
            commissionGeneratedCents: generatedCommission?.commissionAmountCents ?? 0,
          },
        },
        tx
      );

      return { session: updated, commission: generatedCommission };
    });
  }

  async listCommissions(auth: AuthContext, status?: string) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(trainerCommissions.tenantId, tenantId)];

    if (status && ["pending", "approved", "paid", "voided"].includes(status)) {
      conditions.push(
        eq(trainerCommissions.status, status as "pending" | "approved" | "paid" | "voided")
      );
    }

    const rows = await db
      .select({
        comm: trainerCommissions,
        trainerName: sql<string>`${trainers.firstName} || ' ' || ${trainers.lastName}`,
        trainerCode: trainers.trainerCode,
      })
      .from(trainerCommissions)
      .innerJoin(
        trainers,
        and(eq(trainerCommissions.trainerId, trainers.id), eq(trainers.tenantId, tenantId))
      )
      .where(and(...conditions))
      .orderBy(desc(trainerCommissions.createdAt));

    return rows.map(({ comm, trainerName, trainerCode }) => ({
      ...comm,
      basisAmount: comm.basisAmountCents / 100,
      commissionAmount: comm.commissionAmountCents / 100,
      trainerName,
      trainerCode,
    }));
  }

  async approveCommission(auth: AuthContext, commissionId: string, ipAddress?: string) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(trainerCommissions)
      .where(
        and(eq(trainerCommissions.tenantId, tenantId), eq(trainerCommissions.id, commissionId))
      )
      .limit(1);

    if (!existing) throw new NotFoundError("Commission record not found");
    if (existing.status !== "pending") {
      throw new BadRequestError(`Commission is already ${existing.status}`);
    }

    const [updated] = await db
      .update(trainerCommissions)
      .set({
        status: "approved",
        approvedByUserId: auth.userId,
        approvedAt: new Date(),
      })
      .where(
        and(eq(trainerCommissions.tenantId, tenantId), eq(trainerCommissions.id, commissionId))
      )
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: "trainer_commission.approved",
      resourceType: "trainer_commission",
      resourceId: commissionId,
      ipAddress,
      afterValues: { amountCents: updated.commissionAmountCents },
    });

    return updated;
  }

  // ================= 4. EXERCISE LIBRARY, WORKOUT PLANS & ASSESSMENTS =================

  async listExercises(auth: AuthContext, category?: string) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(exercises.tenantId, tenantId), eq(exercises.isActive, true)];
    if (category) {
      conditions.push(eq(exercises.category, category));
    }

    return db
      .select()
      .from(exercises)
      .where(and(...conditions))
      .orderBy(exercises.category, exercises.name);
  }

  async createExercise(
    auth: AuthContext,
    input: z.infer<typeof createExerciseSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    const [created] = await db
      .insert(exercises)
      .values({
        tenantId,
        name: input.name,
        category: input.category,
        muscleGroup: input.muscleGroup,
        equipmentRequired: input.equipmentRequired ?? null,
        difficulty: input.difficulty,
        instructions: input.instructions,
        mediaUrl: input.mediaUrl || null,
        safetyNotes: input.safetyNotes ?? null,
        isActive: true,
        createdByUserId: auth.userId,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      userId: auth.userId,
      action: "exercise.created",
      resourceType: "exercise",
      resourceId: created.id,
      ipAddress,
      afterValues: { name: created.name, category: created.category },
    });

    return created;
  }

  async listWorkoutPlans(auth: AuthContext, memberId?: string) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(workoutPlans.tenantId, tenantId)];

    if (memberId) {
      await this.assertMemberAccess(auth, memberId);
      conditions.push(eq(workoutPlans.memberId, memberId));
    } else if (!this.isPrivilegedManager(auth)) {
      const [meTrainer] = await db
        .select({ id: trainers.id })
        .from(trainers)
        .where(and(eq(trainers.tenantId, tenantId), eq(trainers.userId, auth.userId)))
        .limit(1);
      if (!meTrainer) return [];
      conditions.push(eq(workoutPlans.trainerId, meTrainer.id));
    }

    const plans = await db
      .select({
        plan: workoutPlans,
        memberName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
        memberNumber: members.memberNumber,
        trainerName: sql<string | null>`CASE WHEN ${trainers.id} IS NOT NULL THEN ${trainers.firstName} || ' ' || ${trainers.lastName} ELSE NULL END`,
      })
      .from(workoutPlans)
      .innerJoin(
        members,
        and(eq(workoutPlans.memberId, members.id), eq(members.tenantId, tenantId))
      )
      .leftJoin(
        trainers,
        and(eq(workoutPlans.trainerId, trainers.id), eq(trainers.tenantId, tenantId))
      )
      .where(and(...conditions))
      .orderBy(desc(workoutPlans.createdAt));

    const planIds = plans.map((p) => p.plan.id);
    const items =
      planIds.length > 0
        ? await db
            .select({
              item: workoutPlanExercises,
              exerciseName: exercises.name,
              muscleGroup: exercises.muscleGroup,
            })
            .from(workoutPlanExercises)
            .innerJoin(
              exercises,
              and(
                eq(workoutPlanExercises.exerciseId, exercises.id),
                eq(exercises.tenantId, tenantId)
              )
            )
            .where(
              and(
                eq(workoutPlanExercises.tenantId, tenantId),
                inArray(workoutPlanExercises.workoutPlanId, planIds)
              )
            )
            .orderBy(workoutPlanExercises.sortOrder)
        : [];

    return plans.map(({ plan, memberName, memberNumber, trainerName }) => ({
      ...plan,
      memberName,
      memberNumber,
      trainerName,
      exercises: items
        .filter((i) => i.item.workoutPlanId === plan.id)
        .map((i) => ({
          ...i.item,
          exerciseName: i.exerciseName,
          muscleGroup: i.muscleGroup,
        })),
    }));
  }

  async createWorkoutPlan(
    auth: AuthContext,
    input: z.infer<typeof createWorkoutPlanSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const member = await this.assertMemberAccess(auth, input.memberId);

    const exerciseIds = Array.from(new Set(input.exercises.map((e) => e.exerciseId)));
    const validExercises = await db
      .select({ id: exercises.id })
      .from(exercises)
      .where(and(eq(exercises.tenantId, tenantId), inArray(exercises.id, exerciseIds)));

    if (validExercises.length !== exerciseIds.length) {
      throw new BadRequestError("One or more exercises do not exist in your gym's library");
    }

    return db.transaction(async (tx) => {
      const [plan] = await tx
        .insert(workoutPlans)
        .values({
          tenantId,
          branchId: member.branchId,
          memberId: member.id,
          trainerId: input.trainerId || null,
          title: input.title,
          category: input.category,
          goal: input.goal ?? null,
          weeklySchedule: input.weeklySchedule,
          endDate: input.endDate ? new Date(input.endDate) : null,
          status: "active",
          trainerNotes: input.trainerNotes ?? null,
        })
        .returning();

      await tx.insert(workoutPlanExercises).values(
        input.exercises.map((ex, idx) => ({
          tenantId,
          workoutPlanId: plan.id,
          exerciseId: ex.exerciseId,
          dayLabel: ex.dayLabel,
          sortOrder: idx + 1,
          sets: ex.sets,
          reps: ex.reps,
          weightKg: ex.weightKg ?? null,
          durationMinutes: ex.durationMinutes ?? null,
          restSeconds: ex.restSeconds,
          notes: ex.notes ?? null,
        }))
      );

      await recordAuditLog(
        {
          tenantId,
          branchId: member.branchId,
          userId: auth.userId,
          action: "workout_plan.created",
          resourceType: "workout_plan",
          resourceId: plan.id,
          ipAddress,
          afterValues: {
            memberId: member.id,
            title: plan.title,
            exercisesCount: input.exercises.length,
          },
        },
        tx
      );

      return plan;
    });
  }

  async listAssessments(auth: AuthContext, memberId?: string) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(fitnessAssessments.tenantId, tenantId)];

    if (memberId) {
      await this.assertMemberAccess(auth, memberId);
      conditions.push(eq(fitnessAssessments.memberId, memberId));
    } else if (!this.isPrivilegedManager(auth)) {
      const [meTrainer] = await db
        .select({ id: trainers.id })
        .from(trainers)
        .where(and(eq(trainers.tenantId, tenantId), eq(trainers.userId, auth.userId)))
        .limit(1);
      if (!meTrainer) return [];
      conditions.push(eq(fitnessAssessments.trainerId, meTrainer.id));
    }

    const rows = await db
      .select({
        assessment: fitnessAssessments,
        memberName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
        memberNumber: members.memberNumber,
        trainerName: sql<string | null>`CASE WHEN ${trainers.id} IS NOT NULL THEN ${trainers.firstName} || ' ' || ${trainers.lastName} ELSE NULL END`,
      })
      .from(fitnessAssessments)
      .innerJoin(
        members,
        and(eq(fitnessAssessments.memberId, members.id), eq(members.tenantId, tenantId))
      )
      .leftJoin(
        trainers,
        and(eq(fitnessAssessments.trainerId, trainers.id), eq(trainers.tenantId, tenantId))
      )
      .where(and(...conditions))
      .orderBy(desc(fitnessAssessments.assessedAt));

    return rows.map(({ assessment, memberName, memberNumber, trainerName }) => ({
      ...assessment,
      memberName,
      memberNumber,
      trainerName,
      disclaimer: "Fitness progress tracking metrics only — not a medical diagnosis.",
    }));
  }

  async createAssessment(
    auth: AuthContext,
    input: z.infer<typeof createFitnessAssessmentSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const member = await this.assertMemberAccess(auth, input.memberId);

    let bmiValue: string | null = null;
    if (input.weightKg && input.heightCm && input.heightCm > 0) {
      const heightM = input.heightCm / 100;
      bmiValue = (input.weightKg / (heightM * heightM)).toFixed(2);
    }

    const [created] = await db
      .insert(fitnessAssessments)
      .values({
        tenantId,
        branchId: member.branchId,
        memberId: member.id,
        trainerId: input.trainerId || null,
        weightKg: input.weightKg !== undefined && input.weightKg !== null ? String(input.weightKg) : null,
        heightCm: input.heightCm !== undefined && input.heightCm !== null ? String(input.heightCm) : null,
        bmi: bmiValue,
        bodyFatPercent:
          input.bodyFatPercent !== undefined && input.bodyFatPercent !== null
            ? String(input.bodyFatPercent)
            : null,
        chestCm: input.chestCm !== undefined && input.chestCm !== null ? String(input.chestCm) : null,
        waistCm: input.waistCm !== undefined && input.waistCm !== null ? String(input.waistCm) : null,
        hipsCm: input.hipsCm !== undefined && input.hipsCm !== null ? String(input.hipsCm) : null,
        strengthNotes: input.strengthNotes ?? null,
        enduranceNotes: input.enduranceNotes ?? null,
        flexibilityNotes: input.flexibilityNotes ?? null,
        fitnessGoals: input.fitnessGoals ?? null,
        progressNotes: input.progressNotes ?? null,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: member.branchId,
      userId: auth.userId,
      action: "fitness_assessment.recorded",
      resourceType: "fitness_assessment",
      resourceId: created.id,
      ipAddress,
      afterValues: { memberId: member.id, weightKg: created.weightKg, bmi: created.bmi },
    });

    return created;
  }
}

export const fitnessService = new FitnessService();