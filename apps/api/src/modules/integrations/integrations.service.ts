import { and, desc, eq, or, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  integrationConfigs,
  paymentCallbackLogs,
  notificationDispatchLogs,
} from "../../db/schema/integrations";
import {
  branches,
  members,
  gymEquipment,
  payments,
  sales,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { ForbiddenError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";

export interface UpsertIntegrationInput {
  provider:
    | "daraja_mpesa"
    | "etims"
    | "sms"
    | "email"
    | "whatsapp"
    | "access_hardware";
  branchId?: string | null;
  displayName: string;
  environment?: "sandbox" | "production";
  isEnabled?: boolean;
  credentialsConfigured?: boolean;
  settings?: Record<string, unknown>;
}

export interface DarajaCallbackInput {
  tenantId: string;
  branchId?: string | null;
  checkoutRequestId: string;
  resultCode: number | string;
  resultDesc?: string;
  amount: number;
  mpesaReceiptNumber?: string | null;
  phoneNumber?: string | null;
}

export interface DispatchNotificationInput {
  eventKey: string;
  dedupeKey: string;
  channel?: "in_app" | "sms" | "email" | "whatsapp";
  recipient: string;
  subject?: string;
  body: string;
  branchId?: string | null;
}

export class IntegrationsService {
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

  async listConfigs(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, branchId);
    const conds = [eq(integrationConfigs.tenantId, tenantId)];
    if (resolvedBranch) conds.push(eq(integrationConfigs.branchId, resolvedBranch));

    return db
      .select()
      .from(integrationConfigs)
      .where(and(...conds))
      .orderBy(integrationConfigs.provider);
  }

  async upsertConfig(
    auth: AuthContext,
    input: UpsertIntegrationInput,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, input.branchId);
    const environment = input.environment ?? "sandbox";
    const isEnabled = input.isEnabled ?? false;
    const credentialsConfigured = input.credentialsConfigured ?? false;

    const [existing] = await db
      .select()
      .from(integrationConfigs)
      .where(
        and(
          eq(integrationConfigs.tenantId, tenantId),
          resolvedBranch
            ? eq(integrationConfigs.branchId, resolvedBranch)
            : sql`${integrationConfigs.branchId} IS NULL`,
          eq(integrationConfigs.provider, input.provider)
        )
      )
      .limit(1);

    let saved;
    if (existing) {
      const [updated] = await db
        .update(integrationConfigs)
        .set({
          displayName: input.displayName,
          environment,
          isEnabled,
          credentialsConfigured,
          settings: input.settings ?? existing.settings,
          updatedByUserId: auth.userId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(integrationConfigs.id, existing.id),
            eq(integrationConfigs.tenantId, tenantId)
          )
        )
        .returning();
      saved = updated;
    } else {
      const [inserted] = await db
        .insert(integrationConfigs)
        .values({
          tenantId,
          branchId: resolvedBranch,
          provider: input.provider,
          displayName: input.displayName,
          environment,
          isEnabled,
          credentialsConfigured,
          settings: input.settings ?? {},
          updatedByUserId: auth.userId,
        })
        .returning();
      saved = inserted;
    }

    await recordAuditLog({
      tenantId,
      branchId: resolvedBranch,
      userId: auth.userId,
      action: "integrations.config_saved",
      resourceType: "integration_config",
      resourceId: saved.id,
      ipAddress,
      afterValues: {
        provider: saved.provider,
        environment: saved.environment,
        isEnabled: saved.isEnabled,
        credentialsConfigured: saved.credentialsConfigured,
      },
    });

    return saved;
  }

  async handleDarajaCallback(input: DarajaCallbackInput, ipAddress?: string) {
    const tenantId = input.tenantId;
    const receivedCents = Math.round(Number(input.amount) * 100);
    const numericResultCode = Number(input.resultCode);

    const [dup] = await db
      .select({
        id: paymentCallbackLogs.id,
        verificationStatus: paymentCallbackLogs.verificationStatus,
      })
      .from(paymentCallbackLogs)
      .where(
        and(
          eq(paymentCallbackLogs.tenantId, tenantId),
          eq(paymentCallbackLogs.provider, "daraja_mpesa"),
          eq(paymentCallbackLogs.externalRef, input.checkoutRequestId)
        )
      )
      .limit(1);

    if (dup) {
      return {
        idempotent: true,
        callbackLogId: dup.id,
        verificationStatus: "duplicate",
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const paymentRows: any[] = await db
      .select()
      .from(payments)
      .where(eq(payments.tenantId, tenantId));

    const matchedPayment = paymentRows.find(
      (p) =>
        p.checkoutRequestId === input.checkoutRequestId ||
        p.providerReference === input.checkoutRequestId ||
        p.reference === input.checkoutRequestId
    );

    let verificationStatus = "unmatched";
    let expectedCents: number | null = null;
    let paymentId: string | null = null;
    let saleId: string | null = null;

    if (matchedPayment) {
      paymentId = matchedPayment.id;
      saleId = matchedPayment.saleId ?? null;
      expectedCents = Number(
        matchedPayment.amountCents ?? Math.round(Number(matchedPayment.amount || 0) * 100)
      );

      if (numericResultCode !== 0) {
        verificationStatus = "failed";
      } else if (expectedCents !== null && expectedCents !== receivedCents) {
        verificationStatus = "amount_mismatch";
      } else {
        verificationStatus = "verified";
      }

      await db.transaction(async (tx) => {
        if (verificationStatus === "verified") {
          await tx
            .update(payments)
            .set({
              status: "successful",
              providerReference: input.mpesaReceiptNumber || input.checkoutRequestId,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any)
            .where(and(eq(payments.id, matchedPayment.id), eq(payments.tenantId, tenantId)));

          if (saleId) {
            await tx
              .update(sales)
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .set({ status: "paid", balanceDueCents: 0 } as any)
              .where(and(eq(sales.id, saleId), eq(sales.tenantId, tenantId)));
          }
        } else if (verificationStatus === "failed") {
          await tx
            .update(payments)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .set({ status: "failed" } as any)
            .where(and(eq(payments.id, matchedPayment.id), eq(payments.tenantId, tenantId)));
        }
      });
    } else if (numericResultCode !== 0) {
      verificationStatus = "failed";
    }

    const [logRow] = await db
      .insert(paymentCallbackLogs)
      .values({
        tenantId,
        branchId: input.branchId ?? matchedPayment?.branchId ?? null,
        provider: "daraja_mpesa",
        externalRef: input.checkoutRequestId,
        paymentId,
        saleId,
        expectedAmountCents: expectedCents,
        receivedAmountCents: receivedCents,
        verificationStatus,
        payload: input as unknown as Record<string, unknown>,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: logRow.branchId,
      userId: null,
      action: "payments.daraja_callback",
      resourceType: "payment_callback",
      resourceId: logRow.id,
      ipAddress,
      afterValues: {
        checkoutRequestId: input.checkoutRequestId,
        verificationStatus,
        receivedCents,
        expectedCents,
      },
    });

    return {
      idempotent: false,
      callbackLogId: logRow.id,
      verificationStatus,
      paymentId,
      saleId,
    };
  }

  async listCallbackLogs(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, branchId);
    const conds = [eq(paymentCallbackLogs.tenantId, tenantId)];
    if (resolvedBranch) conds.push(eq(paymentCallbackLogs.branchId, resolvedBranch));

    return db
      .select()
      .from(paymentCallbackLogs)
      .where(and(...conds))
      .orderBy(desc(paymentCallbackLogs.processedAt))
      .limit(30);
  }

  async dispatchNotification(
    auth: AuthContext,
    input: DispatchNotificationInput,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, input.branchId);
    const channel = input.channel ?? "in_app";

    const [existing] = await db
      .select()
      .from(notificationDispatchLogs)
      .where(
        and(
          eq(notificationDispatchLogs.tenantId, tenantId),
          eq(notificationDispatchLogs.dedupeKey, input.dedupeKey)
        )
      )
      .limit(1);

    if (existing) {
      return { deduplicated: true, notification: existing };
    }

    let status = "recorded_in_app";
    let errorDetail: string | null = null;

    if (channel !== "in_app") {
      const candidateConfigs = await db
        .select()
        .from(integrationConfigs)
        .where(
          and(
            eq(integrationConfigs.tenantId, tenantId),
            eq(integrationConfigs.provider, channel),
            resolvedBranch
              ? or(
                  eq(integrationConfigs.branchId, resolvedBranch),
                  sql`${integrationConfigs.branchId} IS NULL`
                )
              : undefined
          )
        );

      const cfg =
        (resolvedBranch
          ? candidateConfigs.find((c) => c.branchId === resolvedBranch)
          : undefined) ??
        candidateConfigs.find((c) => c.branchId === null) ??
        candidateConfigs[0];

      if (!cfg || !cfg.isEnabled || !cfg.credentialsConfigured) {
        status = "deferred_no_credentials";
        errorDetail = `${channel.toUpperCase()} provider is not enabled with live credentials; logged safely without fabricating delivery.`;
      } else {
        status = "queued";
      }
    }

    const [created] = await db
      .insert(notificationDispatchLogs)
      .values({
        tenantId,
        branchId: resolvedBranch,
        eventKey: input.eventKey,
        dedupeKey: input.dedupeKey,
        channel,
        recipient: input.recipient,
        subject: input.subject ?? null,
        body: input.body,
        status,
        errorDetail,
        createdByUserId: auth.userId,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: resolvedBranch,
      userId: auth.userId,
      action: "notifications.dispatched",
      resourceType: "notification_dispatch",
      resourceId: created.id,
      ipAddress,
      afterValues: {
        eventKey: input.eventKey,
        channel,
        status,
      },
    });

    return { deduplicated: false, notification: created };
  }

  async listNotifications(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, branchId);
    const conds = [eq(notificationDispatchLogs.tenantId, tenantId)];
    if (resolvedBranch) conds.push(eq(notificationDispatchLogs.branchId, resolvedBranch));

    return db
      .select()
      .from(notificationDispatchLogs)
      .where(and(...conds))
      .orderBy(desc(notificationDispatchLogs.createdAt))
      .limit(40);
  }

  async runAutomationSweep(auth: AuthContext, branchId?: string, ipAddress?: string) {
    const tenantId = auth.tenantId!;
    const resolvedBranch = await this.resolveAuthorizedBranch(auth, branchId);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const memberRows: any[] = await db
      .select()
      .from(members)
      .where(
        resolvedBranch
          ? and(eq(members.tenantId, tenantId), eq(members.branchId, resolvedBranch))
          : eq(members.tenantId, tenantId)
      );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const eqRows: any[] = await db
      .select()
      .from(gymEquipment)
      .where(
        resolvedBranch
          ? and(eq(gymEquipment.tenantId, tenantId), eq(gymEquipment.branchId, resolvedBranch))
          : eq(gymEquipment.tenantId, tenantId)
      );

    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const candidates: Array<{
      eventKey: string;
      dedupeKey: string;
      recipient: string;
      subject: string;
      body: string;
    }> = [];

    for (const m of memberRows) {
      const expRaw = m.subscriptionEndDate || m.membershipExpiryDate || m.expiresAt;
      if (!expRaw) continue;
      const expMs = new Date(expRaw).getTime();
      if (expMs >= now && expMs <= now + sevenDaysMs) {
        const name =
          m.fullName || `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() || m.id.slice(0, 8);
        const dayBucket = new Date(now).toISOString().slice(0, 10);
        candidates.push({
          eventKey: "membership.expiry_approaching",
          dedupeKey: `exp7d:${m.id}:${dayBucket}`,
          recipient: m.phone || m.email || m.id,
          subject: "Membership Expiring Within 7 Days",
          body: `Renewal reminder for ${name} — subscription ends on ${new Date(expRaw).toISOString().slice(0, 10)}.`,
        });
      }
    }

    for (const eqItem of eqRows) {
      const nextMaint = eqItem.nextMaintenanceDate || eqItem.nextServiceDate;
      if (!nextMaint) continue;
      const mMs = new Date(nextMaint).getTime();
      if (mMs <= now + sevenDaysMs) {
        const dayBucket = new Date(now).toISOString().slice(0, 10);
        candidates.push({
          eventKey: "equipment.maintenance_due",
          dedupeKey: `maint:${eqItem.id}:${dayBucket}`,
          recipient: eqItem.assetTag || eqItem.name || eqItem.id,
          subject: "Equipment Maintenance Due",
          body: `${eqItem.name || "Equipment"} (${eqItem.assetTag || eqItem.id.slice(0, 8)}) has scheduled maintenance due on ${new Date(nextMaint).toISOString().slice(0, 10)}.`,
        });
      }
    }

    let createdCount = 0;
    for (const c of candidates.slice(0, 25)) {
      const res = await this.dispatchNotification(
        auth,
        {
          eventKey: c.eventKey,
          dedupeKey: c.dedupeKey,
          channel: "in_app",
          recipient: c.recipient,
          subject: c.subject,
          body: c.body,
          branchId: resolvedBranch,
        },
        ipAddress
      );
      if (!res.deduplicated) createdCount += 1;
    }

    return {
      evaluatedMembers: memberRows.length,
      evaluatedEquipment: eqRows.length,
      notificationsCreated: createdCount,
    };
  }
}

export const integrationsService = new IntegrationsService();