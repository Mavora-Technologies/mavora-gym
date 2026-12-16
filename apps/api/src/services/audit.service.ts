import { db, DbClient } from "../db";
import { auditLogs } from "../db/schema";

export interface AuditLogInput {
  tenantId: string;
  branchId?: string | null;
  userId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  ipAddress?: string | null;
  reason?: string | null;
  beforeValues?: Record<string, unknown> | null;
  afterValues?: Record<string, unknown> | null;
}

export async function recordAuditLog(input: AuditLogInput, client: DbClient = db): Promise<void> {
  await client.insert(auditLogs).values({
    tenantId: input.tenantId,
    branchId: input.branchId ?? null,
    userId: input.userId ?? null,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    ipAddress: input.ipAddress ?? null,
    reason: input.reason ?? null,
    beforeValues: input.beforeValues ?? null,
    afterValues: input.afterValues ?? null,
  });
}