import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import {
  branches,
  memberCrmTickets,
  memberReferrals,
  gymNotifications,
  memberRetentionFollowups,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import {
  createTicketSchema,
  updateTicketStatusSchema,
  createReferralSchema,
  sendNotificationSchema,
  createRetentionTaskSchema,
  resolveRetentionTaskSchema,
} from "./crm.validation";

export class CrmService {
  private async resolveAuthorizedBranch(
    auth: AuthContext,
    requestedBranchId?: string | null
  ): Promise<string> {
    const tenantId = auth.tenantId!;
    const isAdmin =
      auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
    const targetBranchId = requestedBranchId || auth.activeBranchId || auth.allowedBranchIds[0];

    if (!targetBranchId) throw new BadRequestError("Branch selection is required");

    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, targetBranchId)))
      .limit(1);

    if (!branch) throw new ForbiddenError("Branch does not belong to your organization");
    if (!isAdmin && !auth.allowedBranchIds.includes(branch.id)) {
      throw new ForbiddenError("You are not authorized for this branch");
    }
    return branch.id;
  }

  // ================= 1. FEEDBACK, COMPLAINTS & ENQUIRIES =================

  async listTickets(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(memberCrmTickets.tenantId, tenantId)];
    if (branchId) {
      conds.push(eq(memberCrmTickets.branchId, await this.resolveAuthorizedBranch(auth, branchId)));
    }

    const rows = await db
      .select({
        ticket: memberCrmTickets,
        branchName: branches.name,
      })
      .from(memberCrmTickets)
      .innerJoin(
        branches,
        and(eq(memberCrmTickets.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .where(and(...conds))
      .orderBy(desc(memberCrmTickets.createdAt))
      .limit(100);

    return rows.map(({ ticket, branchName }) => ({ ...ticket, branchName }));
  }

  async createTicket(
    auth: AuthContext,
    input: z.infer<typeof createTicketSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [created] = await db
      .insert(memberCrmTickets)
      .values({
        tenantId,
        branchId,
        memberId: input.memberId ?? null,
        memberName: input.memberName,
        memberContact: input.memberContact ?? null,
        ticketType: input.ticketType,
        subject: input.subject,
        details: input.details,
        rating: input.rating ?? null,
        status: "open",
        assignedToUserId: auth.userId,
        createdByUserId: auth.userId,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "crm.ticket_created",
      resourceType: "member_crm_ticket",
      resourceId: created.id,
      ipAddress,
      afterValues: { ticketType: created.ticketType, subject: created.subject },
    });

    return created;
  }

  async updateTicketStatus(
    auth: AuthContext,
    ticketId: string,
    input: z.infer<typeof updateTicketStatusSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(memberCrmTickets)
      .where(and(eq(memberCrmTickets.tenantId, tenantId), eq(memberCrmTickets.id, ticketId)))
      .limit(1);
    if (!existing) throw new NotFoundError("CRM ticket not found");

    const isDone = input.status === "resolved" || input.status === "closed";
    const [updated] = await db
      .update(memberCrmTickets)
      .set({
        status: input.status,
        resolvedAt: isDone ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(memberCrmTickets.id, existing.id))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: "crm.ticket_status_updated",
      resourceType: "member_crm_ticket",
      resourceId: existing.id,
      ipAddress,
      beforeValues: { status: existing.status },
      afterValues: { status: updated.status },
    });

    return updated;
  }

  // ================= 2. REFERRALS =================

  async listReferrals(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(memberReferrals.tenantId, tenantId)];
    if (branchId) {
      conds.push(eq(memberReferrals.branchId, await this.resolveAuthorizedBranch(auth, branchId)));
    }

    const rows = await db
      .select({
        referral: memberReferrals,
        branchName: branches.name,
      })
      .from(memberReferrals)
      .innerJoin(
        branches,
        and(eq(memberReferrals.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .where(and(...conds))
      .orderBy(desc(memberReferrals.createdAt))
      .limit(100);

    return rows.map(({ referral, branchName }) => ({ ...referral, branchName }));
  }

  async createReferral(
    auth: AuthContext,
    input: z.infer<typeof createReferralSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [created] = await db
      .insert(memberReferrals)
      .values({
        tenantId,
        branchId,
        referrerMemberName: input.referrerMemberName,
        referredName: input.referredName,
        referredPhone: input.referredPhone ?? null,
        rewardNote: input.rewardNote ?? null,
        status: "pending",
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "crm.referral_recorded",
      resourceType: "member_referral",
      resourceId: created.id,
      ipAddress,
      afterValues: {
        referrer: created.referrerMemberName,
        referred: created.referredName,
      },
    });

    return created;
  }

  // ================= 3. NOTIFICATIONS & COMMUNICATIONS =================

  async listNotifications(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(gymNotifications.tenantId, tenantId)];
    if (branchId) {
      conds.push(eq(gymNotifications.branchId, await this.resolveAuthorizedBranch(auth, branchId)));
    }

    return db
      .select()
      .from(gymNotifications)
      .where(and(...conds))
      .orderBy(desc(gymNotifications.createdAt))
      .limit(100);
  }

  async dispatchNotification(
    auth: AuthContext,
    input: z.infer<typeof sendNotificationSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = input.branchId
      ? await this.resolveAuthorizedBranch(auth, input.branchId)
      : auth.activeBranchId || null;

    // External SMS/Email/WhatsApp gateway providers are configured per tenant in integration settings;
    // in-app notifications are immediately available, while external channels are queued/dispatched.
    const deliveryStatus = input.channel === "in_app" ? "sent" : "queued";

    const [created] = await db
      .insert(gymNotifications)
      .values({
        tenantId,
        branchId,
        recipientName: input.recipientName,
        recipientDestination: input.recipientDestination,
        channel: input.channel,
        eventKey: input.eventKey,
        title: input.title,
        message: input.message,
        status: deliveryStatus,
        isRead: false,
        createdByUserId: auth.userId,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: branchId ?? undefined,
      userId: auth.userId,
      action: "crm.notification_dispatched",
      resourceType: "gym_notification",
      resourceId: created.id,
      ipAddress,
      afterValues: {
        channel: created.channel,
        eventKey: created.eventKey,
        status: created.status,
      },
    });

    return created;
  }

  async markNotificationRead(auth: AuthContext, notificationId: string) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(gymNotifications)
      .where(and(eq(gymNotifications.tenantId, tenantId), eq(gymNotifications.id, notificationId)))
      .limit(1);
    if (!existing) throw new NotFoundError("Notification not found");

    const [updated] = await db
      .update(gymNotifications)
      .set({ isRead: true, status: existing.status === "queued" ? "queued" : "read" })
      .where(eq(gymNotifications.id, existing.id))
      .returning();

    return updated;
  }

  // ================= 4. RETENTION FOLLOW-UP TASKS =================

  async listRetentionTasks(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(memberRetentionFollowups.tenantId, tenantId)];
    if (branchId) {
      conds.push(
        eq(memberRetentionFollowups.branchId, await this.resolveAuthorizedBranch(auth, branchId))
      );
    }

    const rows = await db
      .select({
        task: memberRetentionFollowups,
        branchName: branches.name,
      })
      .from(memberRetentionFollowups)
      .innerJoin(
        branches,
        and(
          eq(memberRetentionFollowups.branchId, branches.id),
          eq(branches.tenantId, tenantId)
        )
      )
      .where(and(...conds))
      .orderBy(desc(memberRetentionFollowups.createdAt))
      .limit(100);

    return rows.map(({ task, branchName }) => ({ ...task, branchName }));
  }

  async createRetentionTask(
    auth: AuthContext,
    input: z.infer<typeof createRetentionTaskSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [created] = await db
      .insert(memberRetentionFollowups)
      .values({
        tenantId,
        branchId,
        memberRef: input.memberRef,
        riskReason: input.riskReason,
        actionPlan: input.actionPlan,
        status: "pending",
        assignedToUserId: auth.userId,
      })
      .onConflictDoUpdate({
        target: [
          memberRetentionFollowups.tenantId,
          memberRetentionFollowups.branchId,
          memberRetentionFollowups.memberRef,
          memberRetentionFollowups.riskReason,
        ],
        set: {
          actionPlan: input.actionPlan,
          assignedToUserId: auth.userId,
        },
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "crm.retention_task_saved",
      resourceType: "member_retention_followup",
      resourceId: created.id,
      ipAddress,
      afterValues: { memberRef: created.memberRef, riskReason: created.riskReason },
    });

    return created;
  }

  async updateRetentionTaskStatus(
    auth: AuthContext,
    taskId: string,
    input: z.infer<typeof resolveRetentionTaskSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(memberRetentionFollowups)
      .where(
        and(
          eq(memberRetentionFollowups.tenantId, tenantId),
          eq(memberRetentionFollowups.id, taskId)
        )
      )
      .limit(1);
    if (!existing) throw new NotFoundError("Retention follow-up task not found");

    const [updated] = await db
      .update(memberRetentionFollowups)
      .set({ status: input.status })
      .where(eq(memberRetentionFollowups.id, existing.id))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: "crm.retention_task_updated",
      resourceType: "member_retention_followup",
      resourceId: existing.id,
      ipAddress,
      beforeValues: { status: existing.status },
      afterValues: { status: updated.status },
    });

    return updated;
  }
}

export const crmService = new CrmService();