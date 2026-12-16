import { Request, Response, NextFunction } from "express";
import { and, eq, isNull, gt } from "drizzle-orm";
import { db } from "../db";
import {
  users,
  tenants,
  userSessions,
  userRoles,
  rolePermissions,
  permissions,
  userBranchAccess,
  roles,
} from "../db/schema";
import { verifyAccessToken } from "../utils/jwt";
import { ForbiddenError, UnauthorizedError } from "../utils/errors";

export interface AuthContext {
  userId: string;
  tenantId: string | null;
  sessionId: string;
  email: string;
  isPlatformAdmin: boolean;
  roleSlugs: string[];
  permissions: Set<string>;
  allowedBranchIds: string[];
  activeBranchId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedError("Missing Bearer token");
    }

    const token = authHeader.slice(7).trim();
    const payload = verifyAccessToken(token);

    // Validate live session is active and not revoked
    const [session] = await db
      .select()
      .from(userSessions)
      .where(
        and(
          eq(userSessions.id, payload.sessionId),
          eq(userSessions.userId, payload.sub),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, new Date())
        )
      )
      .limit(1);

    if (!session) {
      throw new UnauthorizedError("Session expired or revoked");
    }

    // Validate user record directly from database (never trust stale claims alone)
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);

    if (!user || user.status !== "active") {
      throw new UnauthorizedError("Account is inactive or suspended");
    }

    // If tenant-scoped user, verify tenant is active
    if (user.tenantId) {
      const [tenant] = await db
        .select({ id: tenants.id, status: tenants.status })
        .from(tenants)
        .where(eq(tenants.id, user.tenantId))
        .limit(1);

      if (!tenant || tenant.status !== "active") {
        throw new ForbiddenError("Gym organization account is suspended or inactive");
      }
    }

    let permissionCodes: string[] = [];
    let roleSlugs: string[] = [];
    let allowedBranchIds: string[] = [];

    if (user.tenantId) {
      const roleRows = await db
        .select({ slug: roles.slug })
        .from(userRoles)
        .innerJoin(roles, and(eq(userRoles.roleId, roles.id), eq(roles.tenantId, user.tenantId)))
        .where(and(eq(userRoles.userId, user.id), eq(userRoles.tenantId, user.tenantId)));

      roleSlugs = roleRows.map((r) => r.slug);

      const permRows = await db
        .select({ code: permissions.code })
        .from(userRoles)
        .innerJoin(
          rolePermissions,
          and(
            eq(userRoles.roleId, rolePermissions.roleId),
            eq(rolePermissions.tenantId, user.tenantId)
          )
        )
        .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
        .where(and(eq(userRoles.userId, user.id), eq(userRoles.tenantId, user.tenantId)));

      permissionCodes = permRows.map((p) => p.code);

      const branchRows = await db
        .select({ branchId: userBranchAccess.branchId })
        .from(userBranchAccess)
        .where(
          and(
            eq(userBranchAccess.userId, user.id),
            eq(userBranchAccess.tenantId, user.tenantId)
          )
        );

      allowedBranchIds = branchRows.map((b) => b.branchId);
    }

    // Optional active branch selector header — ONLY honored if authorized in DB
    const requestedBranchHeader = req.headers["x-branch-id"];
    let activeBranchId: string | null = null;
    if (typeof requestedBranchHeader === "string" && requestedBranchHeader.length > 0) {
      if (
        roleSlugs.includes("gym_owner") ||
        allowedBranchIds.includes(requestedBranchHeader)
      ) {
        activeBranchId = requestedBranchHeader;
      } else {
        throw new ForbiddenError("You are not authorized to access the selected branch");
      }
    }

    req.auth = {
      userId: user.id,
      tenantId: user.tenantId,
      sessionId: session.id,
      email: user.email,
      isPlatformAdmin: user.isPlatformAdmin,
      roleSlugs,
      permissions: new Set(permissionCodes),
      allowedBranchIds,
      activeBranchId,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireTenant(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth || !req.auth.tenantId) {
    return next(new ForbiddenError("Tenant context is required for this endpoint"));
  }
  next();
}

export function requirePermission(permissionCode: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new UnauthorizedError());
    }
    if (!req.auth.permissions.has(permissionCode)) {
      return next(new ForbiddenError(`Missing required permission: ${permissionCode}`));
    }
    next();
  };
}

export function requireBranchAccess(paramKey = "branchId") {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new UnauthorizedError());
    }
    if (req.auth.roleSlugs.includes("gym_owner")) {
      return next();
    }
    const rawParam = req.params[paramKey];
    const paramBranchId = Array.isArray(rawParam) ? rawParam[0] : rawParam;
    const targetBranchId = paramBranchId || req.auth.activeBranchId;
    if (!targetBranchId) {
      return next(new ForbiddenError("Branch context is required"));
    }
    if (!req.auth.allowedBranchIds.includes(targetBranchId)) {
      return next(new ForbiddenError("Access denied for this branch"));
    }
    next();
  };
}
export function requireAnyPermission(permissionCodes: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new UnauthorizedError());
    }
    if (
      req.auth.isPlatformAdmin ||
      permissionCodes.some((code) => req.auth!.permissions.has(code))
    ) {
      return next();
    }
    return next(
      new ForbiddenError(
        `Missing one of required permissions: ${permissionCodes.join(", ")}`
      )
    );
  };
}