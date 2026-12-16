import crypto from "crypto";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  branches,
  members,
  membershipPlans,
  membershipPlanBranches,
  memberships,
  membershipRenewals,
  membershipFreezes,
  membershipCancellations,
  sales,
  saleItems,
  payments,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { z } from "zod";
import {
  createPlanSchema,
  updatePlanSchema,
  createSubscriptionSchema,
  confirmSubscriptionPaymentSchema,
  renewSubscriptionSchema,
  freezeSubscriptionSchema,
  cancelSubscriptionSchema,
} from "./memberships.validation";

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function diffDaysInclusive(start: Date, end: Date): number {
  const ms = end.getTime() - start.getTime();
  return Math.ceil(ms / (24 * 60 * 60 * 1000));
}

function generateReceiptNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `FBM-RCP-${datePart}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export class MembershipsService {
  // ---------------- MEMBERSHIP PLANS ----------------

  async listPlans(auth: AuthContext, activeOnly = false) {
    const tenantId = auth.tenantId!;
    const conditions = [eq(membershipPlans.tenantId, tenantId)];
    if (activeOnly) {
      conditions.push(eq(membershipPlans.isActive, true));
    }

    const plans = await db
      .select()
      .from(membershipPlans)
      .where(and(...conditions))
      .orderBy(desc(membershipPlans.createdAt));

    const branchRows = await db
      .select({
        planId: membershipPlanBranches.planId,
        branchId: branches.id,
        branchName: branches.name,
        branchCode: branches.code,
      })
      .from(membershipPlanBranches)
      .innerJoin(
        branches,
        and(eq(membershipPlanBranches.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .where(eq(membershipPlanBranches.tenantId, tenantId));

    return plans.map((p) => ({
      ...p,
      price: p.priceCents / 100,
      registrationFee: p.registrationFeeCents / 100,
      renewalPrice: p.renewalPriceCents / 100,
      permittedBranches: branchRows
        .filter((b) => b.planId === p.id)
        .map((b) => ({ id: b.branchId, name: b.branchName, code: b.branchCode })),
    }));
  }

  async createPlan(
    auth: AuthContext,
    input: z.infer<typeof createPlanSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const priceCents = toCents(input.price);
    const registrationFeeCents = toCents(input.registrationFee);
    const renewalPriceCents =
      input.renewalPrice !== undefined ? toCents(input.renewalPrice) : priceCents;

    return db.transaction(async (tx) => {
      if (!input.allowAllBranches && input.permittedBranchIds.length > 0) {
        const validBranches = await tx
          .select({ id: branches.id })
          .from(branches)
          .where(
            and(
              eq(branches.tenantId, tenantId),
              inArray(branches.id, input.permittedBranchIds)
            )
          );
        if (validBranches.length !== input.permittedBranchIds.length) {
          throw new BadRequestError("One or more permitted branches do not belong to your gym");
        }
      }

      const planCode =
        input.planCode?.toUpperCase() ||
        `PLN-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

      const [created] = await tx
        .insert(membershipPlans)
        .values({
          tenantId,
          planCode,
          name: input.name,
          description: input.description ?? null,
          planType: input.planType,
          durationDays: input.durationDays,
          priceCents,
          registrationFeeCents,
          renewalPriceCents,
          freezeAllowanceDays: input.freezeAllowanceDays,
          maxFreezeCount: input.maxFreezeCount,
          allowAllBranches: input.allowAllBranches,
          accessStartTime: input.accessStartTime,
          accessEndTime: input.accessEndTime,
          accessDays: input.accessDays,
          classBookingLimit: input.classBookingLimit ?? null,
          ptSessionsIncluded: input.ptSessionsIncluded,
          guestPassesIncluded: input.guestPassesIncluded,
          cancellationPolicy: input.cancellationPolicy ?? null,
          taxRatePercent: input.taxRatePercent,
          isActive: true,
        })
        .returning();

      if (!input.allowAllBranches && input.permittedBranchIds.length > 0) {
        await tx.insert(membershipPlanBranches).values(
          input.permittedBranchIds.map((branchId) => ({
            tenantId,
            planId: created.id,
            branchId,
          }))
        );
      }

      await recordAuditLog(
        {
          tenantId,
          userId: auth.userId,
          action: "membership_plan.created",
          resourceType: "membership_plan",
          resourceId: created.id,
          ipAddress,
          afterValues: {
            planCode: created.planCode,
            name: created.name,
            durationDays: created.durationDays,
            priceCents: created.priceCents,
          },
        },
        tx
      );

      return {
        ...created,
        price: created.priceCents / 100,
        registrationFee: created.registrationFeeCents / 100,
        renewalPrice: created.renewalPriceCents / 100,
      };
    });
  }

  async updatePlan(
    auth: AuthContext,
    planId: string,
    input: z.infer<typeof updatePlanSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(membershipPlans)
        .where(and(eq(membershipPlans.tenantId, tenantId), eq(membershipPlans.id, planId)))
        .limit(1);

      if (!existing) throw new NotFoundError("Membership plan not found");

      const [updated] = await tx
        .update(membershipPlans)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.planType !== undefined ? { planType: input.planType } : {}),
          ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
          ...(input.price !== undefined ? { priceCents: toCents(input.price) } : {}),
          ...(input.registrationFee !== undefined
            ? { registrationFeeCents: toCents(input.registrationFee) }
            : {}),
          ...(input.renewalPrice !== undefined
            ? { renewalPriceCents: toCents(input.renewalPrice) }
            : {}),
          ...(input.freezeAllowanceDays !== undefined
            ? { freezeAllowanceDays: input.freezeAllowanceDays }
            : {}),
          ...(input.maxFreezeCount !== undefined ? { maxFreezeCount: input.maxFreezeCount } : {}),
          ...(input.allowAllBranches !== undefined
            ? { allowAllBranches: input.allowAllBranches }
            : {}),
          ...(input.accessStartTime !== undefined
            ? { accessStartTime: input.accessStartTime }
            : {}),
          ...(input.accessEndTime !== undefined ? { accessEndTime: input.accessEndTime } : {}),
          ...(input.accessDays !== undefined ? { accessDays: input.accessDays } : {}),
          ...(input.classBookingLimit !== undefined
            ? { classBookingLimit: input.classBookingLimit }
            : {}),
          ...(input.ptSessionsIncluded !== undefined
            ? { ptSessionsIncluded: input.ptSessionsIncluded }
            : {}),
          ...(input.guestPassesIncluded !== undefined
            ? { guestPassesIncluded: input.guestPassesIncluded }
            : {}),
          ...(input.cancellationPolicy !== undefined
            ? { cancellationPolicy: input.cancellationPolicy }
            : {}),
          ...(input.taxRatePercent !== undefined ? { taxRatePercent: input.taxRatePercent } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(membershipPlans.tenantId, tenantId), eq(membershipPlans.id, planId)))
        .returning();

      await recordAuditLog(
        {
          tenantId,
          userId: auth.userId,
          action: "membership_plan.updated",
          resourceType: "membership_plan",
          resourceId: planId,
          ipAddress,
          beforeValues: { name: existing.name, priceCents: existing.priceCents, isActive: existing.isActive },
          afterValues: { name: updated.name, priceCents: updated.priceCents, isActive: updated.isActive },
        },
        tx
      );

      return updated;
    });
  }

  // ---------------- SUBSCRIPTIONS LIFECYCLE ----------------

  async listSubscriptions(
    auth: AuthContext,
    query: { status?: string; branchId?: string; memberId?: string; page: number; limit: number }
  ) {
    const tenantId = auth.tenantId!;
    const isOwner = auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");

    const conditions = [eq(memberships.tenantId, tenantId)];

    const targetBranch = query.branchId || auth.activeBranchId || undefined;
    if (targetBranch) {
      if (!isOwner && !auth.allowedBranchIds.includes(targetBranch)) {
        throw new ForbiddenError("Unauthorized branch access");
      }
      conditions.push(eq(memberships.branchId, targetBranch));
    } else if (!isOwner) {
      if (auth.allowedBranchIds.length === 0) return { items: [], total: 0 };
      conditions.push(inArray(memberships.branchId, auth.allowedBranchIds));
    }

    if (
      query.status &&
      ["active", "expired", "frozen", "cancelled", "pending"].includes(query.status)
    ) {
      conditions.push(
        eq(memberships.status, query.status as "active" | "expired" | "frozen" | "cancelled" | "pending")
      );
    }

    if (query.memberId) {
      conditions.push(eq(memberships.memberId, query.memberId));
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [items, countRows] = await Promise.all([
      db
        .select({
          id: memberships.id,
          memberId: memberships.memberId,
          memberNumber: members.memberNumber,
          memberName: sql<string>`${members.firstName} || ' ' || ${members.lastName}`,
          memberPhone: members.phone,
          planId: memberships.planId,
          planName: membershipPlans.name,
          planType: membershipPlans.planType,
          freezeAllowanceDays: membershipPlans.freezeAllowanceDays,
          branchId: memberships.branchId,
          branchName: branches.name,
          startDate: memberships.startDate,
          endDate: memberships.endDate,
          activatedAt: memberships.activatedAt,
          totalDueCents: memberships.totalDueCents,
          pricePaidCents: memberships.pricePaidCents,
          paymentStatus: memberships.paymentStatus,
          status: memberships.status,
          autoRenew: memberships.autoRenew,
          createdAt: memberships.createdAt,
        })
        .from(memberships)
        .innerJoin(
          members,
          and(eq(memberships.memberId, members.id), eq(members.tenantId, tenantId))
        )
        .innerJoin(
          membershipPlans,
          and(eq(memberships.planId, membershipPlans.id), eq(membershipPlans.tenantId, tenantId))
        )
        .innerJoin(
          branches,
          and(eq(memberships.branchId, branches.id), eq(branches.tenantId, tenantId))
        )
        .where(whereClause)
        .orderBy(desc(memberships.createdAt))
        .limit(query.limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(memberships)
        .where(whereClause),
    ]);

    return {
      items: items.map((i) => ({
        ...i,
        totalDue: i.totalDueCents / 100,
        pricePaid: i.pricePaidCents / 100,
        balanceDue: Math.max(0, i.totalDueCents - i.pricePaidCents) / 100,
      })),
      total: countRows[0]?.count ?? 0,
    };
  }

  async createSubscription(
    auth: AuthContext,
    input: z.infer<typeof createSubscriptionSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    if (input.discountAmount > 0 && !auth.permissions.has("discounts.approve")) {
      throw new ForbiddenError("Discount approval permission (discounts.approve) is required");
    }

    return db.transaction(async (tx) => {
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberId)))
        .limit(1);
      if (!member) throw new NotFoundError("Member not found");
      if (member.status === "archived" || member.status === "suspended") {
        throw new BadRequestError(`Cannot create subscription for ${member.status} member`);
      }

      const [plan] = await tx
        .select()
        .from(membershipPlans)
        .where(and(eq(membershipPlans.tenantId, tenantId), eq(membershipPlans.id, input.planId)))
        .limit(1);
      if (!plan || !plan.isActive) {
        throw new NotFoundError("Active membership plan not found");
      }

      const branchId = input.branchId || member.branchId;
      const [branch] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.tenantId, tenantId), eq(branches.id, branchId)))
        .limit(1);
      if (!branch) throw new ForbiddenError("Invalid branch for this organization");

      // Calculate financial totals strictly from DB plan configuration
      const subtotalCents = plan.priceCents + plan.registrationFeeCents;
      const discountCents = Math.min(subtotalCents, toCents(input.discountAmount));
      const taxableCents = subtotalCents - discountCents;
      const taxCents = Math.round((taxableCents * plan.taxRatePercent) / 100);
      const totalCents = taxableCents + taxCents;

      // Determine payment confirmation strictly on the server
      // M-Pesa can only confirm immediately if a verified providerReference is supplied
      let confirmedPaidCents = 0;
      if (input.payment && input.payment.confirmImmediately) {
        if (!auth.permissions.has("pos.sell")) {
          throw new ForbiddenError("pos.sell permission required to confirm payments");
        }
        if (input.payment.method === "mpesa" && !input.payment.providerReference) {
          throw new BadRequestError(
            "M-Pesa payments require a verified provider transaction reference before confirmation"
          );
        }
        confirmedPaidCents = Math.min(totalCents, toCents(input.payment.amount));
      }

      const isFullyPaid = confirmedPaidCents >= totalCents;
      const balanceDueCents = Math.max(0, totalCents - confirmedPaidCents);
      const paymentStatus = isFullyPaid
        ? "paid"
        : confirmedPaidCents > 0
        ? "partial"
        : "unpaid";

      const startDate = input.startDate ? new Date(input.startDate) : new Date();
      const endDate = addDays(startDate, plan.durationDays);

      // 1. Create Sale Invoice Record
      const [sale] = await tx
        .insert(sales)
        .values({
          tenantId,
          branchId,
          memberId: member.id,
          cashierId: auth.userId,
          receiptNumber: generateReceiptNumber(),
          revenueCategory: plan.planType === "daily" ? "daily_pass" : "membership",
          subtotalCents,
          discountCents,
          taxCents,
          totalCents,
          paidCents: confirmedPaidCents,
          balanceDueCents,
          status: isFullyPaid ? "paid" : confirmedPaidCents > 0 ? "partial" : "pending",
        })
        .returning();

      await tx.insert(saleItems).values({
        tenantId,
        saleId: sale.id,
        description: `Membership: ${plan.name} (${plan.durationDays} days)`,
        quantity: 1,
        unitPriceCents: subtotalCents,
        totalCents: taxableCents,
      });

      // 2. Record Payment if initiated or confirmed
      if (input.payment) {
        await tx.insert(payments).values({
          tenantId,
          branchId,
          saleId: sale.id,
          memberId: member.id,
          method: input.payment.method,
          amountCents: toCents(input.payment.amount),
          providerReference: input.payment.providerReference ?? null,
          status: input.payment.confirmImmediately ? "confirmed" : "pending",
          confirmedAt: input.payment.confirmImmediately ? new Date() : null,
        });
      }

      // 3. Create Subscription (Active ONLY when fully paid; otherwise pending)
      const [subscription] = await tx
        .insert(memberships)
        .values({
          tenantId,
          branchId,
          memberId: member.id,
          planId: plan.id,
          saleId: sale.id,
          startDate,
          endDate,
          activatedAt: isFullyPaid ? new Date() : null,
          pricePaidCents: confirmedPaidCents,
          totalDueCents: totalCents,
          paymentStatus,
          status: isFullyPaid ? "active" : "pending",
          autoRenew: input.autoRenew,
          createdByUserId: auth.userId,
        })
        .returning();

      // 4. Sync Member status ONLY if activated
      if (isFullyPaid) {
        await tx
          .update(members)
          .set({ status: "active", updatedAt: new Date() })
          .where(and(eq(members.tenantId, tenantId), eq(members.id, member.id)));
      }

      await recordAuditLog(
        {
          tenantId,
          branchId,
          userId: auth.userId,
          action: "membership.created",
          resourceType: "membership",
          resourceId: subscription.id,
          ipAddress,
          afterValues: {
            memberId: member.id,
            planName: plan.name,
            totalCents,
            confirmedPaidCents,
            status: subscription.status,
            receiptNumber: sale.receiptNumber,
          },
        },
        tx
      );

      return { subscription, sale };
    });
  }

  async confirmSubscriptionPayment(
    auth: AuthContext,
    membershipId: string,
    input: z.infer<typeof confirmSubscriptionPaymentSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [sub] = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.id, membershipId)))
        .limit(1);
      if (!sub) throw new NotFoundError("Subscription not found");
      if (sub.status === "cancelled") {
        throw new BadRequestError("Cannot apply payment to a cancelled subscription");
      }
      if (!sub.saleId) {
        throw new BadRequestError("Subscription has no linked financial invoice");
      }

      const paymentCents = toCents(input.amount);
      const newPaidCents = sub.pricePaidCents + paymentCents;
      const isFullyPaid = newPaidCents >= sub.totalDueCents;
      const balanceDueCents = Math.max(0, sub.totalDueCents - newPaidCents);

      await tx.insert(payments).values({
        tenantId,
        branchId: sub.branchId,
        saleId: sub.saleId,
        memberId: sub.memberId,
        method: input.method,
        amountCents: paymentCents,
        providerReference: input.providerReference,
        status: "confirmed",
        confirmedAt: new Date(),
      });

      await tx
        .update(sales)
        .set({
          paidCents: newPaidCents,
          balanceDueCents,
          status: isFullyPaid ? "paid" : "partial",
        })
        .where(and(eq(sales.tenantId, tenantId), eq(sales.id, sub.saleId)));

      const [updatedSub] = await tx
        .update(memberships)
        .set({
          pricePaidCents: newPaidCents,
          paymentStatus: isFullyPaid ? "paid" : "partial",
          status: isFullyPaid && sub.status === "pending" ? "active" : sub.status,
          activatedAt: isFullyPaid && !sub.activatedAt ? new Date() : sub.activatedAt,
          updatedAt: new Date(),
        })
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.id, membershipId)))
        .returning();

      if (isFullyPaid && updatedSub.status === "active") {
        await tx
          .update(members)
          .set({ status: "active", updatedAt: new Date() })
          .where(and(eq(members.tenantId, tenantId), eq(members.id, sub.memberId)));
      }

      await recordAuditLog(
        {
          tenantId,
          branchId: sub.branchId,
          userId: auth.userId,
          action: "membership.payment_confirmed",
          resourceType: "membership",
          resourceId: membershipId,
          ipAddress,
          beforeValues: { pricePaidCents: sub.pricePaidCents, status: sub.status },
          afterValues: {
            pricePaidCents: updatedSub.pricePaidCents,
            status: updatedSub.status,
            method: input.method,
            providerReference: input.providerReference,
          },
        },
        tx
      );

      return updatedSub;
    });
  }

  async renewSubscription(
    auth: AuthContext,
    previousMembershipId: string,
    input: z.infer<typeof renewSubscriptionSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    if (input.discountAmount > 0 && !auth.permissions.has("discounts.approve")) {
      throw new ForbiddenError("Discount approval permission is required");
    }

    return db.transaction(async (tx) => {
      const [prevSub] = await tx
        .select()
        .from(memberships)
        .where(
          and(eq(memberships.tenantId, tenantId), eq(memberships.id, previousMembershipId))
        )
        .limit(1);
      if (!prevSub) throw new NotFoundError("Previous subscription not found");

      const targetPlanId = input.planId || prevSub.planId;
      const [plan] = await tx
        .select()
        .from(membershipPlans)
        .where(and(eq(membershipPlans.tenantId, tenantId), eq(membershipPlans.id, targetPlanId)))
        .limit(1);
      if (!plan || !plan.isActive) throw new NotFoundError("Active renewal plan not found");

      // Preserve historical subscription — never overwrite dates on prevSub!
      const now = new Date();
      const newStartDate = prevSub.endDate > now ? prevSub.endDate : now;
      const newEndDate = addDays(newStartDate, plan.durationDays);

      const subtotalCents = plan.renewalPriceCents;
      const discountCents = Math.min(subtotalCents, toCents(input.discountAmount));
      const taxableCents = subtotalCents - discountCents;
      const taxCents = Math.round((taxableCents * plan.taxRatePercent) / 100);
      const totalCents = taxableCents + taxCents;

      let confirmedPaidCents = 0;
      if (input.payment && input.payment.confirmImmediately) {
        if (!auth.permissions.has("pos.sell")) {
          throw new ForbiddenError("pos.sell permission required to confirm payments");
        }
        if (input.payment.method === "mpesa" && !input.payment.providerReference) {
          throw new BadRequestError("M-Pesa renewals require a verified provider reference");
        }
        confirmedPaidCents = Math.min(totalCents, toCents(input.payment.amount));
      }

      const isFullyPaid = confirmedPaidCents >= totalCents;
      const balanceDueCents = Math.max(0, totalCents - confirmedPaidCents);

      const [sale] = await tx
        .insert(sales)
        .values({
          tenantId,
          branchId: prevSub.branchId,
          memberId: prevSub.memberId,
          cashierId: auth.userId,
          receiptNumber: generateReceiptNumber(),
          revenueCategory: "renewal",
          subtotalCents,
          discountCents,
          taxCents,
          totalCents,
          paidCents: confirmedPaidCents,
          balanceDueCents,
          status: isFullyPaid ? "paid" : confirmedPaidCents > 0 ? "partial" : "pending",
        })
        .returning();

      await tx.insert(saleItems).values({
        tenantId,
        saleId: sale.id,
        description: `Renewal: ${plan.name} (${plan.durationDays} days)`,
        quantity: 1,
        unitPriceCents: subtotalCents,
        totalCents: taxableCents,
      });

      if (input.payment) {
        await tx.insert(payments).values({
          tenantId,
          branchId: prevSub.branchId,
          saleId: sale.id,
          memberId: prevSub.memberId,
          method: input.payment.method,
          amountCents: toCents(input.payment.amount),
          providerReference: input.payment.providerReference ?? null,
          status: input.payment.confirmImmediately ? "confirmed" : "pending",
          confirmedAt: input.payment.confirmImmediately ? new Date() : null,
        });
      }

      const [newSub] = await tx
        .insert(memberships)
        .values({
          tenantId,
          branchId: prevSub.branchId,
          memberId: prevSub.memberId,
          planId: plan.id,
          previousMembershipId: prevSub.id,
          saleId: sale.id,
          startDate: newStartDate,
          endDate: newEndDate,
          activatedAt: isFullyPaid ? new Date() : null,
          pricePaidCents: confirmedPaidCents,
          totalDueCents: totalCents,
          paymentStatus: isFullyPaid ? "paid" : confirmedPaidCents > 0 ? "partial" : "unpaid",
          status: isFullyPaid ? "active" : "pending",
          autoRenew: prevSub.autoRenew,
          createdByUserId: auth.userId,
        })
        .returning();

      const [renewalRecord] = await tx
        .insert(membershipRenewals)
        .values({
          tenantId,
          branchId: prevSub.branchId,
          memberId: prevSub.memberId,
          previousMembershipId: prevSub.id,
          newMembershipId: newSub.id,
          planId: plan.id,
          saleId: sale.id,
          renewalAmountCents: totalCents,
          renewedByUserId: auth.userId,
        })
        .returning();

      if (isFullyPaid) {
        await tx
          .update(members)
          .set({ status: "active", updatedAt: new Date() })
          .where(and(eq(members.tenantId, tenantId), eq(members.id, prevSub.memberId)));
      }

      await recordAuditLog(
        {
          tenantId,
          branchId: prevSub.branchId,
          userId: auth.userId,
          action: "membership.renewed",
          resourceType: "membership",
          resourceId: newSub.id,
          ipAddress,
          afterValues: {
            previousMembershipId: prevSub.id,
            newMembershipId: newSub.id,
            newEndDate: newEndDate.toISOString(),
            status: newSub.status,
          },
        },
        tx
      );

      return { renewal: renewalRecord, subscription: newSub, sale };
    });
  }

  async freezeSubscription(
    auth: AuthContext,
    membershipId: string,
    input: z.infer<typeof freezeSubscriptionSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const freezeStart = new Date(input.freezeStartDate);
    const freezeEnd = new Date(input.freezeEndDate);
    if (Number.isNaN(freezeStart.getTime()) || Number.isNaN(freezeEnd.getTime()) || freezeEnd <= freezeStart) {
      throw new BadRequestError("Freeze end date must be after freeze start date");
    }

    const requestedDays = diffDaysInclusive(freezeStart, freezeEnd);

    return db.transaction(async (tx) => {
      const [sub] = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.id, membershipId)))
        .limit(1);
      if (!sub) throw new NotFoundError("Subscription not found");
      if (sub.status !== "active") {
        throw new BadRequestError("Only active subscriptions can be frozen");
      }

      const [plan] = await tx
        .select()
        .from(membershipPlans)
        .where(and(eq(membershipPlans.tenantId, tenantId), eq(membershipPlans.id, sub.planId)))
        .limit(1);
      if (!plan) throw new NotFoundError("Associated plan not found");

      if (plan.freezeAllowanceDays <= 0) {
        throw new BadRequestError("This membership plan does not permit freezing");
      }

      const priorFreezes = await tx
        .select()
        .from(membershipFreezes)
        .where(
          and(
            eq(membershipFreezes.tenantId, tenantId),
            eq(membershipFreezes.membershipId, membershipId),
            inArray(membershipFreezes.status, ["approved", "completed"])
          )
        );

      const usedDays = priorFreezes.reduce((sum, f) => sum + f.freezeDays, 0);
      if (priorFreezes.length >= plan.maxFreezeCount) {
        throw new BadRequestError(
          `Maximum freeze count (${plan.maxFreezeCount}) reached for this subscription`
        );
      }
      if (usedDays + requestedDays > plan.freezeAllowanceDays) {
        throw new BadRequestError(
          `Requested ${requestedDays} freeze days exceeds remaining allowance (${plan.freezeAllowanceDays - usedDays} days left)`
        );
      }

      const previousEndDate = sub.endDate;
      const revisedEndDate = addDays(previousEndDate, requestedDays);

      const [freezeRecord] = await tx
        .insert(membershipFreezes)
        .values({
          tenantId,
          branchId: sub.branchId,
          memberId: sub.memberId,
          membershipId: sub.id,
          freezeStartDate: freezeStart,
          freezeEndDate: freezeEnd,
          freezeDays: requestedDays,
          previousEndDate,
          revisedEndDate,
          reason: input.reason,
          status: "approved",
          requestedByUserId: auth.userId,
          approvedByUserId: auth.userId,
        })
        .returning();

      const [updatedSub] = await tx
        .update(memberships)
        .set({
          status: "frozen",
          endDate: revisedEndDate,
          updatedAt: new Date(),
        })
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.id, membershipId)))
        .returning();

      await tx
        .update(members)
        .set({ status: "frozen", updatedAt: new Date() })
        .where(and(eq(members.tenantId, tenantId), eq(members.id, sub.memberId)));

      await recordAuditLog(
        {
          tenantId,
          branchId: sub.branchId,
          userId: auth.userId,
          action: "membership.frozen",
          resourceType: "membership",
          resourceId: membershipId,
          ipAddress,
          reason: input.reason,
          beforeValues: { status: sub.status, endDate: previousEndDate.toISOString() },
          afterValues: {
            status: "frozen",
            freezeDays: requestedDays,
            revisedEndDate: revisedEndDate.toISOString(),
          },
        },
        tx
      );

      return { freeze: freezeRecord, subscription: updatedSub };
    });
  }

  async unfreezeSubscription(auth: AuthContext, membershipId: string, ipAddress?: string) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [sub] = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.id, membershipId)))
        .limit(1);
      if (!sub) throw new NotFoundError("Subscription not found");
      if (sub.status !== "frozen") {
        throw new BadRequestError("Subscription is not currently frozen");
      }

      await tx
        .update(membershipFreezes)
        .set({ status: "completed", resumedAt: new Date() })
        .where(
          and(
            eq(membershipFreezes.tenantId, tenantId),
            eq(membershipFreezes.membershipId, membershipId),
            eq(membershipFreezes.status, "approved")
          )
        );

      const nextStatus = sub.endDate < new Date() ? "expired" : "active";

      const [updatedSub] = await tx
        .update(memberships)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.id, membershipId)))
        .returning();

      await tx
        .update(members)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(and(eq(members.tenantId, tenantId), eq(members.id, sub.memberId)));

      await recordAuditLog(
        {
          tenantId,
          branchId: sub.branchId,
          userId: auth.userId,
          action: "membership.unfrozen",
          resourceType: "membership",
          resourceId: membershipId,
          ipAddress,
          beforeValues: { status: "frozen" },
          afterValues: { status: nextStatus },
        },
        tx
      );

      return updatedSub;
    });
  }

  async cancelSubscription(
    auth: AuthContext,
    membershipId: string,
    input: z.infer<typeof cancelSubscriptionSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [sub] = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.id, membershipId)))
        .limit(1);
      if (!sub) throw new NotFoundError("Subscription not found");
      if (sub.status === "cancelled") {
        throw new BadRequestError("Subscription is already cancelled");
      }

      const outstandingBalanceCents = Math.max(0, sub.totalDueCents - sub.pricePaidCents);
      const refundEligibleCents = Math.min(sub.pricePaidCents, toCents(input.refundEligibleAmount));

      const [cancellation] = await tx
        .insert(membershipCancellations)
        .values({
          tenantId,
          branchId: sub.branchId,
          memberId: sub.memberId,
          membershipId: sub.id,
          reason: input.reason,
          outstandingBalanceCents,
          refundEligibleCents,
          approvedByUserId: auth.userId,
        })
        .returning();

      const [updatedSub] = await tx
        .update(memberships)
        .set({ status: "cancelled", autoRenew: false, updatedAt: new Date() })
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.id, membershipId)))
        .returning();

      await tx
        .update(members)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(members.tenantId, tenantId), eq(members.id, sub.memberId)));

      await recordAuditLog(
        {
          tenantId,
          branchId: sub.branchId,
          userId: auth.userId,
          action: "membership.cancelled",
          resourceType: "membership",
          resourceId: membershipId,
          ipAddress,
          reason: input.reason,
          beforeValues: { status: sub.status },
          afterValues: {
            status: "cancelled",
            outstandingBalanceCents,
            refundEligibleCents,
          },
        },
        tx
      );

      return { cancellation, subscription: updatedSub };
    });
  }

  async runExpirySweep(auth: AuthContext, ipAddress?: string) {
    const tenantId = auth.tenantId!;
    const now = new Date();

    return db.transaction(async (tx) => {
      const expiredSubs = await tx
        .update(memberships)
        .set({ status: "expired", updatedAt: now })
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            eq(memberships.status, "active"),
            lt(memberships.endDate, now)
          )
        )
        .returning({ id: memberships.id, memberId: memberships.memberId });

      const affectedMemberIds = Array.from(new Set(expiredSubs.map((s) => s.memberId)));

      for (const memberId of affectedMemberIds) {
        // Only mark member expired if they don't hold another active renewed subscription
        const [stillActive] = await tx
          .select({ id: memberships.id })
          .from(memberships)
          .where(
            and(
              eq(memberships.tenantId, tenantId),
              eq(memberships.memberId, memberId),
              eq(memberships.status, "active")
            )
          )
          .limit(1);

        if (!stillActive) {
          await tx
            .update(members)
            .set({ status: "expired", updatedAt: now })
            .where(and(eq(members.tenantId, tenantId), eq(members.id, memberId)));
        }
      }

      if (expiredSubs.length > 0) {
        await recordAuditLog(
          {
            tenantId,
            userId: auth.userId,
            action: "membership.expiry_sweep",
            resourceType: "membership",
            ipAddress,
            afterValues: { expiredCount: expiredSubs.length },
          },
          tx
        );
      }

      return { expiredCount: expiredSubs.length };
    });
  }
}

export const membershipsService = new MembershipsService();