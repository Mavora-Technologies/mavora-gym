import { and, desc, eq, ilike, sql, gte, lte } from "drizzle-orm";
import { db } from "../../db";
import { auditLogs, users, branches } from "../../db/schema";

export class AuditQueryService {
  async list(params: {
    tenantId: string;
    branchId?: string;
    action?: string;
    resourceType?: string;
    fromDate?: Date;
    toDate?: Date;
    page: number;
    limit: number;
  }) {
    const conditions = [eq(auditLogs.tenantId, params.tenantId)];

    if (params.branchId) {
      conditions.push(eq(auditLogs.branchId, params.branchId));
    }
    if (params.action) {
      conditions.push(ilike(auditLogs.action, `%${params.action}%`));
    }
    if (params.resourceType) {
      conditions.push(eq(auditLogs.resourceType, params.resourceType));
    }
    if (params.fromDate) {
      conditions.push(gte(auditLogs.createdAt, params.fromDate));
    }
    if (params.toDate) {
      conditions.push(lte(auditLogs.createdAt, params.toDate));
    }

    const whereClause = and(...conditions);
    const offset = (params.page - 1) * params.limit;

    const [items, countResult] = await Promise.all([
      db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          resourceType: auditLogs.resourceType,
          resourceId: auditLogs.resourceId,
          ipAddress: auditLogs.ipAddress,
          reason: auditLogs.reason,
          beforeValues: auditLogs.beforeValues,
          afterValues: auditLogs.afterValues,
          createdAt: auditLogs.createdAt,
          actorName: sql<string | null>`CASE WHEN ${users.id} IS NOT NULL THEN ${users.firstName} || ' ' || ${users.lastName} ELSE NULL END`,
          actorEmail: users.email,
          branchName: branches.name,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.userId, users.id))
        .leftJoin(branches, eq(auditLogs.branchId, branches.id))
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt))
        .limit(params.limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(auditLogs)
        .where(whereClause),
    ]);

    return { items, total: countResult[0]?.count ?? 0 };
  }
}

export const auditQueryService = new AuditQueryService();