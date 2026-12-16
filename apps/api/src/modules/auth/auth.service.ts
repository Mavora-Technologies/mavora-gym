import crypto from "crypto";
import { and, eq, isNull, gt } from "drizzle-orm";
import { db } from "../../db";
import {
  tenants,
  tenantSubscriptions,
  branches,
  branchSettings,
  users,
  permissions,
  roles,
  rolePermissions,
  userRoles,
  userBranchAccess,
  userSessions,
  loginAttempts,
} from "../../db/schema";
import {
  PERMISSION_CATALOG,
  DEFAULT_TENANT_ROLES,
} from "../../utils/permissions.catalog";
import { hashPassword, verifyPassword, hashToken } from "../../utils/password";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../../utils/jwt";
import { ConflictError, UnauthorizedError, ForbiddenError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { z } from "zod";
import { registerOrganizationSchema, loginSchema } from "./auth.validation";

type RegisterOrgInput = z.infer<typeof registerOrganizationSchema>;
type LoginInput = z.infer<typeof loginSchema>;

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || "gym"}-${suffix}`;
}

export class AuthService {
  async registerOrganization(
    input: RegisterOrgInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const normalizedEmail = input.ownerEmail.toLowerCase();

    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingUser) {
      throw new ConflictError("An account with this owner email already exists");
    }

    const passwordHash = await hashPassword(input.password);
    const trialEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const sessionExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    return db.transaction(async (tx) => {
      // 1. Ensure canonical permissions catalog exists (only inserts when missing)
      let allPermRows = await tx.select().from(permissions);
      if (allPermRows.length < PERMISSION_CATALOG.length) {
        await tx
          .insert(permissions)
          .values(PERMISSION_CATALOG)
          .onConflictDoNothing({ target: permissions.code });
        allPermRows = await tx.select().from(permissions);
      }
      const permByCode = new Map(allPermRows.map((p) => [p.code, p.id]));

      // 2. Create Tenant Organization
      const [tenant] = await tx
        .insert(tenants)
        .values({
          name: input.organizationName,
          slug: slugify(input.organizationName),
          email: input.organizationEmail.toLowerCase(),
          phone: input.organizationPhone,
          kraPin: input.kraPin || null,
          currency: "KES",
          timezone: "Africa/Nairobi",
          status: "active",
        })
        .returning();

      // 3. Create Initial SaaS Subscription
      await tx.insert(tenantSubscriptions).values({
        tenantId: tenant.id,
        plan: "growth",
        status: "trialing",
        maxBranches: 5,
        maxStaff: 50,
        endsAt: trialEndsAt,
      });

      // 4. Create Primary Branch & Default Settings
      const [primaryBranch] = await tx
        .insert(branches)
        .values({
          tenantId: tenant.id,
          name: input.branchName,
          code: input.branchCode.toUpperCase(),
          city: input.branchCity || null,
          address: input.branchAddress || null,
          phone: input.organizationPhone,
          email: input.organizationEmail.toLowerCase(),
          isHeadquarters: true,
          status: "active",
        })
        .returning();

      await tx.insert(branchSettings).values({
        tenantId: tenant.id,
        branchId: primaryBranch.id,
      });

      // 5. Batch-insert ALL default roles & role_permissions
      const createdRoles = await tx
        .insert(roles)
        .values(
          DEFAULT_TENANT_ROLES.map((roleDef) => ({
            tenantId: tenant.id,
            name: roleDef.name,
            slug: roleDef.slug,
            description: roleDef.description,
            isSystemRole: true,
          }))
        )
        .returning();

      const roleIdBySlug = new Map(createdRoles.map((r) => [r.slug, r.id]));
      const ownerRoleId = roleIdBySlug.get("gym_owner");

      const allRolePermValues = DEFAULT_TENANT_ROLES.flatMap((roleDef) => {
        const roleId = roleIdBySlug.get(roleDef.slug);
        if (!roleId) return [];
        return roleDef.permissions
          .map((code) => permByCode.get(code))
          .filter((id): id is string => Boolean(id))
          .map((permissionId) => ({
            tenantId: tenant.id,
            roleId,
            permissionId,
          }));
      });

      if (allRolePermValues.length > 0) {
        await tx.insert(rolePermissions).values(allRolePermValues);
      }

      // 6. Create Owner User
      const [owner] = await tx
        .insert(users)
        .values({
          tenantId: tenant.id,
          isPlatformAdmin: false,
          firstName: input.ownerFirstName,
          lastName: input.ownerLastName,
          email: normalizedEmail,
          phone: input.ownerPhone,
          passwordHash,
          status: "active",
          lastLoginAt: new Date(),
        })
        .returning();

      // 7. Assign Gym Owner Role & Branch Access
      if (ownerRoleId) {
        await tx.insert(userRoles).values({
          tenantId: tenant.id,
          userId: owner.id,
          roleId: ownerRoleId,
        });
      }

      await tx.insert(userBranchAccess).values({
        tenantId: tenant.id,
        userId: owner.id,
        branchId: primaryBranch.id,
        isDefault: true,
      });

      // 8. Create Session using pre-generated UUID
      const sessionId = crypto.randomUUID();

      const accessToken = signAccessToken({
        sub: owner.id,
        tenantId: tenant.id,
        sessionId,
        isPlatformAdmin: false,
      });

      const refreshToken = signRefreshToken({
        sub: owner.id,
        tenantId: tenant.id,
        sessionId,
      });

      await tx.insert(userSessions).values({
        id: sessionId,
        tenantId: tenant.id,
        userId: owner.id,
        refreshTokenHash: hashToken(refreshToken),
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        expiresAt: sessionExpiresAt,
      });

      // 9. Audit Log
      await recordAuditLog(
        {
          tenantId: tenant.id,
          branchId: primaryBranch.id,
          userId: owner.id,
          action: "tenant.registered",
          resourceType: "tenant",
          resourceId: tenant.id,
          ipAddress: meta.ipAddress,
          afterValues: {
            organizationName: tenant.name,
            primaryBranchCode: primaryBranch.code,
            ownerEmail: owner.email,
          },
        },
        tx
      );

      return {
        accessToken,
        refreshToken,
        tenant,
        primaryBranch,
        owner: {
          id: owner.id,
          firstName: owner.firstName,
          lastName: owner.lastName,
          email: owner.email,
          phone: owner.phone,
        },
      };
    });
  }

  async login(input: LoginInput, meta: { ipAddress?: string; userAgent?: string }) {
    const normalizedEmail = input.email.toLowerCase();

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user) {
      await db.insert(loginAttempts).values({
        email: normalizedEmail,
        success: false,
        failureReason: "USER_NOT_FOUND",
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });
      throw new UnauthorizedError("Invalid email or password");
    }

    const validPassword = await verifyPassword(input.password, user.passwordHash);
    if (!validPassword) {
      await db.insert(loginAttempts).values({
        email: normalizedEmail,
        tenantId: user.tenantId,
        userId: user.id,
        success: false,
        failureReason: "INVALID_PASSWORD",
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });
      if (user.tenantId) {
        await recordAuditLog({
          tenantId: user.tenantId,
          userId: user.id,
          action: "auth.login_failed",
          resourceType: "user",
          resourceId: user.id,
          ipAddress: meta.ipAddress,
          reason: "Invalid credentials",
        });
      }
      throw new UnauthorizedError("Invalid email or password");
    }

    if (user.status !== "active") {
      throw new ForbiddenError("Your account has been suspended or deactivated");
    }

    if (user.tenantId) {
      const [tenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, user.tenantId))
        .limit(1);

      if (!tenant || tenant.status !== "active") {
        throw new ForbiddenError("This gym organization is currently inactive");
      }
    }

    const sessionId = crypto.randomUUID();
    const sessionExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const accessToken = signAccessToken({
      sub: user.id,
      tenantId: user.tenantId,
      sessionId,
      isPlatformAdmin: user.isPlatformAdmin,
    });

    const refreshToken = signRefreshToken({
      sub: user.id,
      tenantId: user.tenantId,
      sessionId,
    });

    await db.insert(userSessions).values({
      id: sessionId,
      tenantId: user.tenantId,
      userId: user.id,
      refreshTokenHash: hashToken(refreshToken),
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      expiresAt: sessionExpiresAt,
    });

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await db.insert(loginAttempts).values({
      email: normalizedEmail,
      tenantId: user.tenantId,
      userId: user.id,
      success: true,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    });

    if (user.tenantId) {
      await recordAuditLog({
        tenantId: user.tenantId,
        userId: user.id,
        action: "auth.login_success",
        resourceType: "user_session",
        resourceId: sessionId,
        ipAddress: meta.ipAddress,
      });
    }

    return { accessToken, refreshToken };
  }

  async refresh(refreshTokenInput: string) {
    const payload = verifyRefreshToken(refreshTokenInput);
    const tokenHash = hashToken(refreshTokenInput);

    const [session] = await db
      .select()
      .from(userSessions)
      .where(
        and(
          eq(userSessions.id, payload.sessionId),
          eq(userSessions.userId, payload.sub),
          eq(userSessions.refreshTokenHash, tokenHash),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, new Date())
        )
      )
      .limit(1);

    if (!session) {
      throw new UnauthorizedError("Refresh session is invalid or expired");
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!user || user.status !== "active") {
      throw new UnauthorizedError("User account is inactive");
    }

    const accessToken = signAccessToken({
      sub: user.id,
      tenantId: user.tenantId,
      sessionId: session.id,
      isPlatformAdmin: user.isPlatformAdmin,
    });

    const newRefreshToken = signRefreshToken({
      sub: user.id,
      tenantId: user.tenantId,
      sessionId: session.id,
    });

    await db
      .update(userSessions)
      .set({
        refreshTokenHash: hashToken(newRefreshToken),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      })
      .where(eq(userSessions.id, session.id));

    return { accessToken, refreshToken: newRefreshToken };
  }

  async logout(sessionId: string, tenantId: string | null, userId: string, ipAddress?: string) {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId)));

    if (tenantId) {
      await recordAuditLog({
        tenantId,
        userId,
        action: "auth.logout",
        resourceType: "user_session",
        resourceId: sessionId,
        ipAddress,
      });
    }
  }

  async getMe(userId: string, tenantId: string | null) {
    const [user] = await db
      .select({
        id: users.id,
        tenantId: users.tenantId,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        phone: users.phone,
        status: users.status,
        isPlatformAdmin: users.isPlatformAdmin,
        lastLoginAt: users.lastLoginAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) throw new UnauthorizedError();

    let tenant = null;
    let userBranchList: Array<{
      id: string;
      name: string;
      code: string;
      isHeadquarters: boolean;
      status: string;
    }> = [];
    let roleList: Array<{ id: string; name: string; slug: string }> = [];
    let permissionList: string[] = [];

    if (tenantId) {
      const [tenantRow] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      tenant = tenantRow ?? null;

      roleList = await db
        .select({ id: roles.id, name: roles.name, slug: roles.slug })
        .from(userRoles)
        .innerJoin(roles, and(eq(userRoles.roleId, roles.id), eq(roles.tenantId, tenantId)))
        .where(and(eq(userRoles.userId, userId), eq(userRoles.tenantId, tenantId)));

      const permRows = await db
        .select({ code: permissions.code })
        .from(userRoles)
        .innerJoin(
          rolePermissions,
          and(eq(userRoles.roleId, rolePermissions.roleId), eq(rolePermissions.tenantId, tenantId))
        )
        .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
        .where(and(eq(userRoles.userId, userId), eq(userRoles.tenantId, tenantId)));

      permissionList = Array.from(new Set(permRows.map((p) => p.code)));

      const isOwner = roleList.some((r) => r.slug === "gym_owner");
      if (isOwner) {
        userBranchList = await db
          .select({
            id: branches.id,
            name: branches.name,
            code: branches.code,
            isHeadquarters: branches.isHeadquarters,
            status: branches.status,
          })
          .from(branches)
          .where(eq(branches.tenantId, tenantId));
      } else {
        userBranchList = await db
          .select({
            id: branches.id,
            name: branches.name,
            code: branches.code,
            isHeadquarters: branches.isHeadquarters,
            status: branches.status,
          })
          .from(userBranchAccess)
          .innerJoin(
            branches,
            and(eq(userBranchAccess.branchId, branches.id), eq(branches.tenantId, tenantId))
          )
          .where(
            and(eq(userBranchAccess.userId, userId), eq(userBranchAccess.tenantId, tenantId))
          );
      }
    }

    return {
      user,
      tenant,
      roles: roleList,
      permissions: permissionList,
      branches: userBranchList,
    };
  }
}

export const authService = new AuthService();