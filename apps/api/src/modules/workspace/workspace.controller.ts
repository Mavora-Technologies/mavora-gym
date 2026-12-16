// apps/api/src/modules/workspace/workspace.controller.ts
import { Request, Response, NextFunction } from "express";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import * as schema from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";
import { BadRequestError, NotFoundError } from "../../utils/errors";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tenantsTable: any = (schema as any).tenants;

const updateTenantSchema = z.object({
  name: z.string().min(1).optional(),
  tradingName: z.string().min(1).optional(),
  legalName: z.string().nullable().optional(),
  slug: z.string().min(1).optional(),
  taxPin: z.string().nullable().optional(),
  segment: z.string().nullable().optional(),
  registrationNo: z.string().nullable().optional(),
  email: z.string().email().nullable().optional().or(z.literal("")),
  phone: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  currency: z.string().min(2).max(10).optional(),
  logoUrl: z.string().nullable().optional(),
  settings: z.record(z.unknown()).optional(),
});

const acknowledgeSchema = z.object({
  ids: z.array(z.string().min(1)).min(1),
  branchId: z.string().uuid().nullable().optional(),
});

export class WorkspaceController {
  private ensureTenantsTable() {
    if (!tenantsTable) {
      throw new Error("`tenants` table is not exported from ../../db/schema.");
    }
  }

  async getCurrentTenant(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      this.ensureTenantsTable();
      const tenantId = req.auth?.tenantId;
      if (!tenantId) throw new BadRequestError("Tenant context is required");

      const [tenant] = await db
        .select()
        .from(tenantsTable)
        .where(eq(tenantsTable.id, tenantId))
        .limit(1);

      if (!tenant) throw new NotFoundError("Tenant not found");
      res.status(200).json({ success: true, data: tenant });
    } catch (err) {
      next(err);
    }
  }

  async updateCurrentTenant(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      this.ensureTenantsTable();
      const tenantId = req.auth?.tenantId;
      if (!tenantId) throw new BadRequestError("Tenant context is required");

      const input = updateTenantSchema.parse(req.body);
      const [existing] = await db
        .select()
        .from(tenantsTable)
        .where(eq(tenantsTable.id, tenantId))
        .limit(1);

      if (!existing) throw new NotFoundError("Tenant not found");

      const nextName = input.tradingName ?? input.name ?? existing.name;
      const mergedSettings = {
        ...(typeof existing.settings === "object" && existing.settings ? existing.settings : {}),
        ...(input.settings ?? {}),
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const patchValues: any = {
        name: nextName,
        ...(input.tradingName !== undefined ? { tradingName: input.tradingName } : {}),
        ...(input.legalName !== undefined ? { legalName: input.legalName } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.taxPin !== undefined ? { taxPin: input.taxPin } : {}),
        ...(input.segment !== undefined ? { segment: input.segment } : {}),
        ...(input.registrationNo !== undefined ? { registrationNo: input.registrationNo } : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
        ...(input.settings !== undefined ? { settings: mergedSettings } : {}),
        updatedAt: new Date(),
      };

      const [updated] = await db
        .update(tenantsTable)
        .set(patchValues)
        .where(and(eq(tenantsTable.id, tenantId)))
        .returning();

      await recordAuditLog({
        tenantId,
        branchId: req.auth?.activeBranchId ?? null,
        userId: req.auth!.userId,
        action: "tenant.settings_updated",
        resourceType: "tenant",
        resourceId: tenantId,
        ipAddress: req.ip,
        afterValues: {
          name: updated.name,
          currency: updated.currency,
          settings: mergedSettings,
        },
      });

      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }

  async acknowledgeNotifications(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const tenantId = req.auth?.tenantId;
      if (!tenantId) throw new BadRequestError("Tenant context is required");

      const input = acknowledgeSchema.parse(req.body);

      await recordAuditLog({
        tenantId,
        branchId: input.branchId ?? req.auth?.activeBranchId ?? null,
        userId: req.auth!.userId,
        action: "notifications.acknowledged",
        resourceType: "notification_batch",
        resourceId: tenantId,
        ipAddress: req.ip,
        afterValues: {
          acknowledgedCount: input.ids.length,
          ids: input.ids.slice(0, 100),
        },
      });

      res.status(200).json({
        success: true,
        data: { acknowledgedIds: input.ids },
      });
    } catch (err) {
      next(err);
    }
  }
}

export const workspaceController = new WorkspaceController();