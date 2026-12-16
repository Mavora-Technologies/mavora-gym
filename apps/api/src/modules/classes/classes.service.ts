import { and, asc, desc, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  branches,
  members,
  memberships,
  trainers,
  fitnessClasses,
  classBookings,
  classCategories,
  classWaitlists,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { z } from "zod";
import {
  createClassCategorySchema,
  createClassSchema,
  updateClassSchema,
  bookClassSchema,
  updateBookingAttendanceSchema,
} from "./classes.validation";

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function stepOccurrence(start: Date, end: Date, rule: "none" | "daily" | "weekly", index: number) {
  if (index === 0 || rule === "none") return { start, end };
  const daysDelta = rule === "daily" ? index : index * 7;
  const ms = daysDelta * 24 * 60 * 60 * 1000;
  return {
    start: new Date(start.getTime() + ms),
    end: new Date(end.getTime() + ms),
  };
}

export class ClassesService {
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

  // ================= 1. CLASS CATEGORIES =================

  async listCategories(auth: AuthContext) {
    const tenantId = auth.tenantId!;
    return db
      .select()
      .from(classCategories)
      .where(and(eq(classCategories.tenantId, tenantId), eq(classCategories.isActive, true)))
      .orderBy(classCategories.name);
  }

  async createCategory(
    auth: AuthContext,
    input: z.infer<typeof createClassCategorySchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const slug = slugify(input.name);
    if (!slug) throw new BadRequestError("Invalid category name");

    const [existing] = await db
      .select({ id: classCategories.id })
      .from(classCategories)
      .where(and(eq(classCategories.tenantId, tenantId), eq(classCategories.slug, slug)))
      .limit(1);

    if (existing) {
      throw new ConflictError(`Class category "${input.name}" already exists`);
    }

    const [created] = await db
      .insert(classCategories)
      .values({
        tenantId,
        name: input.name,
        slug,
        description: input.description ?? null,
        colorHex: input.colorHex,
        defaultCapacity: input.defaultCapacity,
        isActive: true,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      userId: auth.userId,
      action: "class_category.created",
      resourceType: "class_category",
      resourceId: created.id,
      ipAddress,
      afterValues: { name: created.name, defaultCapacity: created.defaultCapacity },
    });

    return created;
  }

  // ================= 2. CLASS SCHEDULING & CONFLICT DETECTION =================

  async listClasses(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(fitnessClasses.tenantId, tenantId)];

    const targetBranch = branchId || auth.activeBranchId || undefined;
    if (targetBranch) {
      const validId = await this.resolveAuthorizedBranch(auth, targetBranch);
      conditions.push(eq(fitnessClasses.branchId, validId));
    }

    const [classRows, bookingCounts, waitlistCounts] = await Promise.all([
      db
        .select({
          cls: fitnessClasses,
          branchName: branches.name,
          branchCode: branches.code,
          trainerName: sql<string | null>`CASE WHEN ${trainers.id} IS NOT NULL THEN ${trainers.firstName} || ' ' || ${trainers.lastName} ELSE NULL END`,
        })
        .from(fitnessClasses)
        .innerJoin(
          branches,
          and(eq(fitnessClasses.branchId, branches.id), eq(branches.tenantId, tenantId))
        )
        .leftJoin(
          trainers,
          and(eq(fitnessClasses.trainerId, trainers.id), eq(trainers.tenantId, tenantId))
        )
        .where(and(...conditions))
        .orderBy(desc(fitnessClasses.scheduledStart))
        .limit(100),
      db
        .select({
          classId: classBookings.classId,
          booked: sql<number>`COUNT(*) FILTER (WHERE ${classBookings.status} IN ('confirmed', 'checked_in', 'attended'))::int`,
          attended: sql<number>`COUNT(*) FILTER (WHERE ${classBookings.status} IN ('checked_in', 'attended'))::int`,
          noShows: sql<number>`COUNT(*) FILTER (WHERE ${classBookings.status} = 'no_show')::int`,
        })
        .from(classBookings)
        .where(eq(classBookings.tenantId, tenantId))
        .groupBy(classBookings.classId),
      db
        .select({
          classId: classWaitlists.classId,
          waiting: sql<number>`count(*)::int`,
        })
        .from(classWaitlists)
        .where(and(eq(classWaitlists.tenantId, tenantId), eq(classWaitlists.status, "waiting")))
        .groupBy(classWaitlists.classId),
    ]);

    const bookingMap = new Map(bookingCounts.map((r) => [r.classId, r]));
    const waitlistMap = new Map(waitlistCounts.map((r) => [r.classId, r.waiting]));

    return classRows.map(({ cls, branchName, branchCode, trainerName }) => {
      const b = bookingMap.get(cls.id);
      const bookedCount = b?.booked ?? 0;
      const waitlistCount = waitlistMap.get(cls.id) ?? 0;
      const availableSpots = Math.max(0, cls.maxCapacity - bookedCount);
      const utilizationPercent = Math.min(
        100,
        Math.round((bookedCount / Math.max(1, cls.maxCapacity)) * 100)
      );

      return {
        ...cls,
        branchName,
        branchCode,
        trainerName,
        price: cls.priceCents / 100,
        bookedCount,
        availableSpots,
        isFull: bookedCount >= cls.maxCapacity,
        waitlistCount,
        attendedCount: b?.attended ?? 0,
        noShowCount: b?.noShows ?? 0,
        utilizationPercent,
      };
    });
  }

  async createClassSchedule(
    auth: AuthContext,
    input: z.infer<typeof createClassSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);
    const baseStart = new Date(input.scheduledStart);
    const baseEnd = new Date(input.scheduledEnd);

    if (
      Number.isNaN(baseStart.getTime()) ||
      Number.isNaN(baseEnd.getTime()) ||
      baseEnd <= baseStart
    ) {
      throw new BadRequestError("Class end time must be after start time");
    }

    const count = input.recurringRule === "none" ? 1 : input.occurrences;

    return db.transaction(async (tx) => {
      if (input.trainerId) {
        const [trainer] = await tx
          .select({ id: trainers.id })
          .from(trainers)
          .where(and(eq(trainers.tenantId, tenantId), eq(trainers.id, input.trainerId)))
          .limit(1);
        if (!trainer) {
          throw new NotFoundError("Assigned instructor not found in this organization");
        }
      }

      const createdClasses = [];

      for (let i = 0; i < count; i++) {
        const { start, end } = stepOccurrence(baseStart, baseEnd, input.recurringRule, i);

        if (input.trainerId) {
          const [instructorConflict] = await tx
            .select({ id: fitnessClasses.id, name: fitnessClasses.name })
            .from(fitnessClasses)
            .where(
              and(
                eq(fitnessClasses.tenantId, tenantId),
                eq(fitnessClasses.trainerId, input.trainerId),
                ne(fitnessClasses.status, "cancelled"),
                lt(fitnessClasses.scheduledStart, end),
                gt(fitnessClasses.scheduledEnd, start)
              )
            )
            .limit(1);

          if (instructorConflict) {
            throw new ConflictError(
              `Instructor is already assigned to "${instructorConflict.name}" during this time window`
            );
          }
        }

        if (input.room && input.room.trim().length > 0) {
          const [roomConflict] = await tx
            .select({ id: fitnessClasses.id, name: fitnessClasses.name })
            .from(fitnessClasses)
            .where(
              and(
                eq(fitnessClasses.tenantId, tenantId),
                eq(fitnessClasses.branchId, branchId),
                sql`LOWER(${fitnessClasses.room}) = LOWER(${input.room.trim()})`,
                ne(fitnessClasses.status, "cancelled"),
                lt(fitnessClasses.scheduledStart, end),
                gt(fitnessClasses.scheduledEnd, start)
              )
            )
            .limit(1);

          if (roomConflict) {
            throw new ConflictError(
              `Studio/room "${input.room}" is already booked by "${roomConflict.name}" during this slot`
            );
          }
        }

        const [cls] = await tx
          .insert(fitnessClasses)
          .values({
            tenantId,
            branchId,
            trainerId: input.trainerId || null,
            name: input.name,
            category: input.category,
            room: input.room?.trim() || null,
            scheduledStart: start,
            scheduledEnd: end,
            maxCapacity: input.maxCapacity,
            priceCents: toCents(input.price),
            status: "scheduled",
          })
          .returning();

        createdClasses.push(cls);
      }

      await recordAuditLog(
        {
          tenantId,
          branchId,
          userId: auth.userId,
          action: "class.scheduled",
          resourceType: "fitness_class",
          resourceId: createdClasses[0].id,
          ipAddress,
          afterValues: {
            name: input.name,
            category: input.category,
            occurrencesCreated: createdClasses.length,
            recurringRule: input.recurringRule,
            maxCapacity: input.maxCapacity,
          },
        },
        tx
      );

      return createdClasses;
    });
  }

  async updateClass(
    auth: AuthContext,
    classId: string,
    input: z.infer<typeof updateClassSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(fitnessClasses)
      .where(and(eq(fitnessClasses.tenantId, tenantId), eq(fitnessClasses.id, classId)))
      .limit(1);
    if (!existing) throw new NotFoundError("Class not found");

    const [updated] = await db
      .update(fitnessClasses)
      .set({
        ...(input.trainerId !== undefined ? { trainerId: input.trainerId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.room !== undefined ? { room: input.room } : {}),
        ...(input.maxCapacity !== undefined ? { maxCapacity: input.maxCapacity } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      })
      .where(and(eq(fitnessClasses.tenantId, tenantId), eq(fitnessClasses.id, classId)))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: input.status === "cancelled" ? "class.cancelled" : "class.updated",
      resourceType: "fitness_class",
      resourceId: classId,
      ipAddress,
      beforeValues: { status: existing.status, trainerId: existing.trainerId },
      afterValues: { status: updated.status, trainerId: updated.trainerId },
    });

    return updated;
  }

  // ================= 3. BOOKINGS, CAPACITY ENFORCEMENT & AUTO-WAITLIST PROMOTION =================

  async getClassRoster(auth: AuthContext, classId: string) {
    const tenantId = auth.tenantId!;
    const [cls] = await db
      .select()
      .from(fitnessClasses)
      .where(and(eq(fitnessClasses.tenantId, tenantId), eq(fitnessClasses.id, classId)))
      .limit(1);
    if (!cls) throw new NotFoundError("Class not found");

    const [bookings, waitlist] = await Promise.all([
      db
        .select({
          booking: classBookings,
          memberName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
          memberNumber: members.memberNumber,
          memberPhone: members.phone,
        })
        .from(classBookings)
        .innerJoin(
          members,
          and(eq(classBookings.memberId, members.id), eq(members.tenantId, tenantId))
        )
        .where(and(eq(classBookings.tenantId, tenantId), eq(classBookings.classId, classId)))
        .orderBy(desc(classBookings.bookedAt)),
      db
        .select({
          wait: classWaitlists,
          memberName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
          memberNumber: members.memberNumber,
          memberPhone: members.phone,
        })
        .from(classWaitlists)
        .innerJoin(
          members,
          and(eq(classWaitlists.memberId, members.id), eq(members.tenantId, tenantId))
        )
        .where(
          and(
            eq(classWaitlists.tenantId, tenantId),
            eq(classWaitlists.classId, classId),
            eq(classWaitlists.status, "waiting")
          )
        )
        .orderBy(asc(classWaitlists.position)),
    ]);

    return {
      class: cls,
      bookings: bookings.map((b) => ({
        ...b.booking,
        memberName: b.memberName,
        memberNumber: b.memberNumber,
        memberPhone: b.memberPhone,
      })),
      waitlist: waitlist.map((w) => ({
        ...w.wait,
        memberName: w.memberName,
        memberNumber: w.memberNumber,
        memberPhone: w.memberPhone,
      })),
    };
  }

  async bookOrWaitlistMember(
    auth: AuthContext,
    classId: string,
    input: z.infer<typeof bookClassSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [[cls], [member]] = await Promise.all([
        tx
          .select()
          .from(fitnessClasses)
          .where(and(eq(fitnessClasses.tenantId, tenantId), eq(fitnessClasses.id, classId)))
          .limit(1),
        tx
          .select()
          .from(members)
          .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberId)))
          .limit(1),
      ]);

      if (!cls) throw new NotFoundError("Class not found");
      if (cls.status === "cancelled" || cls.status === "completed") {
        throw new BadRequestError(`Cannot book a ${cls.status} class`);
      }
      if (!member || ["suspended", "frozen", "archived"].includes(member.status)) {
        throw new BadRequestError("Member is not eligible to book classes in current status");
      }

      const [activeSub] = await tx
        .select({ id: memberships.id, endDate: memberships.endDate })
        .from(memberships)
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            eq(memberships.memberId, member.id),
            eq(memberships.status, "active")
          )
        )
        .limit(1);

      if (!activeSub || activeSub.endDate < new Date()) {
        throw new BadRequestError("Member must hold an active, unexpired membership to book classes");
      }

      const [dupBooking] = await tx
        .select({ id: classBookings.id, status: classBookings.status })
        .from(classBookings)
        .where(
          and(
            eq(classBookings.tenantId, tenantId),
            eq(classBookings.classId, classId),
            eq(classBookings.memberId, member.id),
            inArray(classBookings.status, ["confirmed", "checked_in", "attended"])
          )
        )
        .limit(1);

      if (dupBooking) {
        throw new ConflictError("Member already has an active booking for this class");
      }

      const [occRow] = await tx
        .select({
          count: sql<number>`count(*)::int`,
        })
        .from(classBookings)
        .where(
          and(
            eq(classBookings.tenantId, tenantId),
            eq(classBookings.classId, classId),
            inArray(classBookings.status, ["confirmed", "checked_in", "attended"])
          )
        );

      const currentBooked = occRow?.count ?? 0;

      if (currentBooked < cls.maxCapacity) {
        const [booking] = await tx
          .insert(classBookings)
          .values({
            tenantId,
            branchId: cls.branchId,
            classId: cls.id,
            memberId: member.id,
            status: "confirmed",
          })
          .returning();

        await recordAuditLog(
          {
            tenantId,
            branchId: cls.branchId,
            userId: auth.userId,
            action: "class.booking_confirmed",
            resourceType: "class_booking",
            resourceId: booking.id,
            ipAddress,
            afterValues: { classId: cls.id, className: cls.name, memberId: member.id },
          },
          tx
        );

        return { mode: "booked" as const, booking };
      }

      const [existingWait] = await tx
        .select({ id: classWaitlists.id })
        .from(classWaitlists)
        .where(
          and(
            eq(classWaitlists.tenantId, tenantId),
            eq(classWaitlists.classId, classId),
            eq(classWaitlists.memberId, member.id),
            eq(classWaitlists.status, "waiting")
          )
        )
        .limit(1);

      if (existingWait) {
        throw new ConflictError("Member is already waiting in line for this class");
      }

      const [maxPosRow] = await tx
        .select({ maxPos: sql<number>`COALESCE(MAX(${classWaitlists.position}), 0)::int` })
        .from(classWaitlists)
        .where(and(eq(classWaitlists.tenantId, tenantId), eq(classWaitlists.classId, classId)));

      const nextPosition = (maxPosRow?.maxPos ?? 0) + 1;

      const [waitEntry] = await tx
        .insert(classWaitlists)
        .values({
          tenantId,
          branchId: cls.branchId,
          classId: cls.id,
          memberId: member.id,
          position: nextPosition,
          status: "waiting",
        })
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: cls.branchId,
          userId: auth.userId,
          action: "class.waitlist_joined",
          resourceType: "class_waitlist",
          resourceId: waitEntry.id,
          ipAddress,
          afterValues: { classId: cls.id, memberId: member.id, position: nextPosition },
        },
        tx
      );

      return { mode: "waitlisted" as const, waitlistEntry: waitEntry };
    });
  }

  async cancelBookingAndPromote(
    auth: AuthContext,
    bookingId: string,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [booking] = await tx
        .select()
        .from(classBookings)
        .where(and(eq(classBookings.tenantId, tenantId), eq(classBookings.id, bookingId)))
        .limit(1);

      if (!booking) throw new NotFoundError("Booking not found");
      if (booking.status === "cancelled") {
        throw new BadRequestError("Booking is already cancelled");
      }

      const wasOccupyingSeat = ["confirmed", "checked_in", "attended"].includes(booking.status);

      const [cancelledBooking] = await tx
        .update(classBookings)
        .set({ status: "cancelled" })
        .where(and(eq(classBookings.tenantId, tenantId), eq(classBookings.id, bookingId)))
        .returning();

      let promotedBooking = null;
      let promotedWaitlistEntry = null;

      if (wasOccupyingSeat) {
        const [nextWaiting] = await tx
          .select()
          .from(classWaitlists)
          .where(
            and(
              eq(classWaitlists.tenantId, tenantId),
              eq(classWaitlists.classId, booking.classId),
              eq(classWaitlists.status, "waiting")
            )
          )
          .orderBy(asc(classWaitlists.position), asc(classWaitlists.joinedAt))
          .limit(1);

        if (nextWaiting) {
          const [newBooking] = await tx
            .insert(classBookings)
            .values({
              tenantId,
              branchId: booking.branchId,
              classId: booking.classId,
              memberId: nextWaiting.memberId,
              status: "confirmed",
            })
            .returning();

          const [updatedWait] = await tx
            .update(classWaitlists)
            .set({
              status: "promoted",
              promotedAt: new Date(),
              promotedByUserId: auth.userId,
            })
            .where(and(eq(classWaitlists.tenantId, tenantId), eq(classWaitlists.id, nextWaiting.id)))
            .returning();

          promotedBooking = newBooking;
          promotedWaitlistEntry = updatedWait;
        }
      }

      await recordAuditLog(
        {
          tenantId,
          branchId: booking.branchId,
          userId: auth.userId,
          action: promotedBooking
            ? "class.booking_cancelled_and_waitlist_promoted"
            : "class.booking_cancelled",
          resourceType: "class_booking",
          resourceId: booking.id,
          ipAddress,
          afterValues: {
            cancelledBookingId: booking.id,
            promotedMemberId: promotedBooking?.memberId ?? null,
            promotedBookingId: promotedBooking?.id ?? null,
          },
        },
        tx
      );

      return {
        cancelledBooking,
        promotedBooking,
        promotedWaitlistEntry,
      };
    });
  }

  async updateBookingAttendance(
    auth: AuthContext,
    bookingId: string,
    input: z.infer<typeof updateBookingAttendanceSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    if (input.status === "cancelled") {
      return this.cancelBookingAndPromote(auth, bookingId, ipAddress);
    }

    const [booking] = await db
      .select()
      .from(classBookings)
      .where(and(eq(classBookings.tenantId, tenantId), eq(classBookings.id, bookingId)))
      .limit(1);

    if (!booking) throw new NotFoundError("Booking not found");

    const [updated] = await db
      .update(classBookings)
      .set({ status: input.status })
      .where(and(eq(classBookings.tenantId, tenantId), eq(classBookings.id, bookingId)))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: booking.branchId,
      userId: auth.userId,
      action: `class.booking_${input.status}`,
      resourceType: "class_booking",
      resourceId: bookingId,
      ipAddress,
      afterValues: { memberId: booking.memberId, status: input.status },
    });

    return { booking: updated };
  }
}

export const classesService = new ClassesService();