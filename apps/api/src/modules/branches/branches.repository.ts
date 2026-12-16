import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, DbClient } from "../../db";
import { branches, branchSettings, userBranchAccess } from "../../db/schema";

export class BranchesRepository {
  async list(params: {
    tenantId: string;
    allowedBranchIds: string[] | null;
    search?: string;
    status?: "active" | "inactive" | "archived";
    page: number;
    limit: number;
  }) {
    const conditions = [eq(branches.tenantId, params.tenantId)];

    if (params.allowedBranchIds !== null) {
      if (params.allowedBranchIds.length === 0) {
        return { items: [], total: 0 };
      }
      conditions.push(inArray(branches.id, params.allowedBranchIds));
    }

    if (params.status) {
      conditions.push(eq(branches.status, params.status));
    }

    if (params.search) {
      const pattern = `%${params.search}%`;
      conditions.push(
        or(
          ilike(branches.name, pattern),
          ilike(branches.code, pattern),
          ilike(branches.city, pattern)
        )!
      );
    }

    const whereClause = and(...conditions);
    const offset = (params.page - 1) * params.limit;

    const [items, countResult] = await Promise.all([
      db
        .select()
        .from(branches)
        .where(whereClause)
        .orderBy(desc(branches.isHeadquarters), desc(branches.createdAt))
        .limit(params.limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(branches)
        .where(whereClause),
    ]);

    return { items, total: countResult[0]?.count ?? 0 };
  }

  async findById(tenantId: string, branchId: string, client: DbClient = db) {
    const [row] = await client
      .select()
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, branchId)))
      .limit(1);
    return row ?? null;
  }

  async create(
    tenantId: string,
    creatorUserId: string,
    data: {
      name: string;
      code: string;
      address?: string | null;
      city?: string | null;
      phone?: string | null;
      email?: string | null;
      isHeadquarters: boolean;
    },
    client: DbClient = db
  ) {
    const [created] = await client
      .insert(branches)
      .values({
        tenantId,
        name: data.name,
        code: data.code.toUpperCase(),
        address: data.address || null,
        city: data.city || null,
        phone: data.phone || null,
        email: data.email || null,
        isHeadquarters: data.isHeadquarters,
        status: "active",
      })
      .returning();

    await client.insert(branchSettings).values({
      tenantId,
      branchId: created.id,
    });

    await client
      .insert(userBranchAccess)
      .values({
        tenantId,
        userId: creatorUserId,
        branchId: created.id,
        isDefault: false,
      })
      .onConflictDoNothing();

    return created;
  }

  async update(
    tenantId: string,
    branchId: string,
    data: Partial<typeof branches.$inferInsert>,
    client: DbClient = db
  ) {
    const [updated] = await client
      .update(branches)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, branchId)))
      .returning();
    return updated ?? null;
  }
}

export const branchesRepository = new BranchesRepository();