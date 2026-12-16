import { and, eq, inArray, asc } from "drizzle-orm";
import { db } from "../../db";
import {
  permissions,
  roles,
  rolePermissions,
  users,
  userRoles,
  userBranchAccess,
  branches,
} from "../../db/schema";
import { hashPassword } from "../../utils/password";
import { recordAuditLog } from "../../services/audit.service";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../utils/errors";
import { AuthContext } from "../../middleware/auth.middleware";
import { z } from "zod";
import {
  createRoleSchema,
  updateRolePermissionsSchema,
  createStaffSchema,
  updateStaffAccessSchema,
} from "./rbac.validation";

export class RbacService {
  async listPermissions() {
    return db.select().from(permissions).orderBy(asc(permissions.module), asc(permissions.code));
  }

  async listRoles(tenantId: string) {
    const tenantRoles = await db
      .select()
      .from(roles)
      .where(eq(roles.tenantId, tenantId))
      .orderBy(asc(roles.name));

    const rpRows = await db
      .select({
        roleId: rolePermissions.roleId,
        code: permissions.code,
      })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.tenantId, tenantId));

    const permsByRole = new Map<string, string[]>();
    for (const row of rpRows) {
      const list = permsByRole.get(row.roleId) ?? [];
      list.push(row.code);
      permsByRole.set(row.roleId, list);
    }

    return tenantRoles.map((r) => ({
      ...r,
      permissions: permsByRole.get(r.id) ?? [],
    }));
  }

  async createRole(
    auth: AuthContext,
    input: z.infer<typeof createRoleSchema>,
    ipAddress?: string
  ) {
    const slug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");

    return db.transaction(async (tx) => {
      const [created] = await tx
        .insert(roles)
        .values({
          tenantId: auth.tenantId!,
          name: input.name,
          slug,
          description: input.description ?? null,
          isSystemRole: false,
        })
        .returning();

      if (input.permissionCodes.length > 0) {
        const permRows = await tx
          .select()
          .from(permissions)
          .where(inArray(permissions.code, input.permissionCodes));

        if (permRows.length > 0) {
          await tx.insert(rolePermissions).values(
            permRows.map((p) => ({
              tenantId: auth.tenantId!,
              roleId: created.id,
              permissionId: p.id,
            }))
          );
        }
      }

      await recordAuditLog(
        {
          tenantId: auth.tenantId!,
          userId: auth.userId,
          action: "role.created",
          resourceType: "role",
          resourceId: created.id,
          ipAddress,
          afterValues: { name: created.name, permissionCodes: input.permissionCodes },
        },
        tx
      );

      return { ...created, permissions: input.permissionCodes };
    });
  }

  async updateRolePermissions(
    auth: AuthContext,
    roleId: string,
    input: z.infer<typeof updateRolePermissionsSchema>,
    ipAddress?: string
  ) {
    return db.transaction(async (tx) => {
      const [role] = await tx
        .select()
        .from(roles)
        .where(and(eq(roles.tenantId, auth.tenantId!), eq(roles.id, roleId)))
        .limit(1);

      if (!role) throw new NotFoundError("Role not found");
      if (role.slug === "gym_owner") {
        throw new BadRequestError("Gym Owner core permissions cannot be restricted");
      }

      const previousPerms = await tx
        .select({ code: permissions.code })
        .from(rolePermissions)
        .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
        .where(
          and(
            eq(rolePermissions.tenantId, auth.tenantId!),
            eq(rolePermissions.roleId, roleId)
          )
        );

      await tx
        .delete(rolePermissions)
        .where(
          and(
            eq(rolePermissions.tenantId, auth.tenantId!),
            eq(rolePermissions.roleId, roleId)
          )
        );

      if (input.permissionCodes.length > 0) {
        const matchedPerms = await tx
          .select()
          .from(permissions)
          .where(inArray(permissions.code, input.permissionCodes));

        if (matchedPerms.length > 0) {
          await tx.insert(rolePermissions).values(
            matchedPerms.map((p) => ({
              tenantId: auth.tenantId!,
              roleId,
              permissionId: p.id,
            }))
          );
        }
      }

      await recordAuditLog(
        {
          tenantId: auth.tenantId!,
          userId: auth.userId,
          action: "role.permissions_updated",
          resourceType: "role",
          resourceId: roleId,
          ipAddress,
          beforeValues: { permissions: previousPerms.map((p) => p.code) },
          afterValues: { permissions: input.permissionCodes },
        },
        tx
      );

      return { ...role, permissions: input.permissionCodes };
    });
  }

  async listStaff(tenantId: string) {
    const staffUsers = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        phone: users.phone,
        status: users.status,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.tenantId, tenantId))
      .orderBy(asc(users.firstName));

    const userRoleRows = await db
      .select({
        userId: userRoles.userId,
        roleId: roles.id,
        roleName: roles.name,
        roleSlug: roles.slug,
      })
      .from(userRoles)
      .innerJoin(roles, and(eq(userRoles.roleId, roles.id), eq(roles.tenantId, tenantId)))
      .where(eq(userRoles.tenantId, tenantId));

    const branchAccessRows = await db
      .select({
        userId: userBranchAccess.userId,
        branchId: branches.id,
        branchName: branches.name,
        branchCode: branches.code,
      })
      .from(userBranchAccess)
      .innerJoin(
        branches,
        and(eq(userBranchAccess.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .where(eq(userBranchAccess.tenantId, tenantId));

    return staffUsers.map((u) => ({
      ...u,
      roles: userRoleRows
        .filter((r) => r.userId === u.id)
        .map((r) => ({ id: r.roleId, name: r.roleName, slug: r.roleSlug })),
      branches: branchAccessRows
        .filter((b) => b.userId === u.id)
        .map((b) => ({ id: b.branchId, name: b.branchName, code: b.branchCode })),
    }));
  }

  async createStaff(
    auth: AuthContext,
    input: z.infer<typeof createStaffSchema>,
    ipAddress?: string
  ) {
    const normalizedEmail = input.email.toLowerCase();

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing) {
      throw new ConflictError("A user with this email already exists");
    }

    const passwordHash = await hashPassword(input.password);

    return db.transaction(async (tx) => {
      // Verify role belongs to THIS tenant
      const [role] = await tx
        .select()
        .from(roles)
        .where(and(eq(roles.tenantId, auth.tenantId!), eq(roles.id, input.roleId)))
        .limit(1);

      if (!role) throw new BadRequestError("Invalid role for this organization");

      // Verify all requested branches belong to THIS tenant
      const validBranches = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(
          and(
            eq(branches.tenantId, auth.tenantId!),
            inArray(branches.id, input.branchIds)
          )
        );

      if (validBranches.length !== input.branchIds.length) {
        throw new BadRequestError("One or more branch IDs do not belong to this organization");
      }

      const [staff] = await tx
        .insert(users)
        .values({
          tenantId: auth.tenantId!,
          firstName: input.firstName,
          lastName: input.lastName,
          email: normalizedEmail,
          phone: input.phone ?? null,
          passwordHash,
          status: "active",
        })
        .returning({
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
          phone: users.phone,
          status: users.status,
          createdAt: users.createdAt,
        });

      await tx.insert(userRoles).values({
        tenantId: auth.tenantId!,
        userId: staff.id,
        roleId: role.id,
      });

      await tx.insert(userBranchAccess).values(
        input.branchIds.map((branchId, idx) => ({
          tenantId: auth.tenantId!,
          userId: staff.id,
          branchId,
          isDefault: idx === 0,
        }))
      );

      await recordAuditLog(
        {
          tenantId: auth.tenantId!,
          branchId: input.branchIds[0],
          userId: auth.userId,
          action: "staff.created",
          resourceType: "user",
          resourceId: staff.id,
          ipAddress,
          afterValues: {
            email: staff.email,
            role: role.slug,
            branchIds: input.branchIds,
          },
        },
        tx
      );

      return staff;
    });
  }

  async updateStaffAccess(
    auth: AuthContext,
    targetUserId: string,
    input: z.infer<typeof updateStaffAccessSchema>,
    ipAddress?: string
  ) {
    return db.transaction(async (tx) => {
      const [targetUser] = await tx
        .select()
        .from(users)
        .where(and(eq(users.tenantId, auth.tenantId!), eq(users.id, targetUserId)))
        .limit(1);

      if (!targetUser) throw new NotFoundError("Staff member not found");

      if (input.status) {
        if (targetUser.id === auth.userId && input.status !== "active") {
          throw new BadRequestError("You cannot suspend or deactivate your own account");
        }
        await tx
          .update(users)
          .set({ status: input.status, updatedAt: new Date() })
          .where(and(eq(users.tenantId, auth.tenantId!), eq(users.id, targetUserId)));
      }

      if (input.roleId) {
        const [role] = await tx
          .select()
          .from(roles)
          .where(and(eq(roles.tenantId, auth.tenantId!), eq(roles.id, input.roleId)))
          .limit(1);
        if (!role) throw new BadRequestError("Invalid role for this organization");

        await tx
          .delete(userRoles)
          .where(and(eq(userRoles.tenantId, auth.tenantId!), eq(userRoles.userId, targetUserId)));

        await tx.insert(userRoles).values({
          tenantId: auth.tenantId!,
          userId: targetUserId,
          roleId: role.id,
        });
      }

      if (input.branchIds) {
        const validBranches = await tx
          .select({ id: branches.id })
          .from(branches)
          .where(
            and(
              eq(branches.tenantId, auth.tenantId!),
              inArray(branches.id, input.branchIds)
            )
          );
        if (validBranches.length !== input.branchIds.length) {
          throw new BadRequestError("Invalid branch assignment for this organization");
        }

        await tx
          .delete(userBranchAccess)
          .where(
            and(
              eq(userBranchAccess.tenantId, auth.tenantId!),
              eq(userBranchAccess.userId, targetUserId)
            )
          );

        await tx.insert(userBranchAccess).values(
          input.branchIds.map((branchId, idx) => ({
            tenantId: auth.tenantId!,
            userId: targetUserId,
            branchId,
            isDefault: idx === 0,
          }))
        );
      }

      await recordAuditLog(
        {
          tenantId: auth.tenantId!,
          userId: auth.userId,
          action: "staff.access_updated",
          resourceType: "user",
          resourceId: targetUserId,
          ipAddress,
          reason: input.reason,
          beforeValues: { status: targetUser.status },
          afterValues: input as unknown as Record<string, unknown>,
        },
        tx
      );

      return { id: targetUserId, updated: true };
    });
  }
}

export const rbacService = new RbacService();