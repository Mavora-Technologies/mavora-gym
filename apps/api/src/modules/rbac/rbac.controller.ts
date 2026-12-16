import { Request, Response, NextFunction } from "express";
import { rbacService } from "./rbac.service";
import {
  createRoleSchema,
  updateRolePermissionsSchema,
  createStaffSchema,
  updateStaffAccessSchema,
} from "./rbac.validation";

export class RbacController {
  async listPermissions(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await rbacService.listPermissions();
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listRoles(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await rbacService.listRoles(req.auth!.tenantId!);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createRoleSchema.parse(req.body);
      const data = await rbacService.createRole(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateRolePermissions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roleId = Array.isArray(req.params.roleId)
        ? req.params.roleId[0]
        : req.params.roleId;
      const payload = updateRolePermissionsSchema.parse(req.body);
      const data = await rbacService.updateRolePermissions(
        req.auth!,
        roleId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await rbacService.listStaff(req.auth!.tenantId!);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createStaffSchema.parse(req.body);
      const data = await rbacService.createStaff(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateStaffAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = Array.isArray(req.params.userId)
        ? req.params.userId[0]
        : req.params.userId;
      const payload = updateStaffAccessSchema.parse(req.body);
      const data = await rbacService.updateStaffAccess(
        req.auth!,
        userId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const rbacController = new RbacController();