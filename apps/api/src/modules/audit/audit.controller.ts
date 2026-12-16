import { Request, Response, NextFunction } from "express";
import { auditQueryService } from "./audit.service";

export class AuditController {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
      const action = typeof req.query.action === "string" ? req.query.action.trim() : undefined;
      const resourceType =
        typeof req.query.resourceType === "string" && req.query.resourceType.trim()
          ? req.query.resourceType.trim()
          : undefined;
      const branchId =
        typeof req.query.branchId === "string" && req.query.branchId.trim()
          ? req.query.branchId.trim()
          : req.auth!.activeBranchId ?? undefined;

      const fromDate =
        typeof req.query.fromDate === "string" && req.query.fromDate
          ? new Date(req.query.fromDate)
          : undefined;
      const toDate =
        typeof req.query.toDate === "string" && req.query.toDate
          ? new Date(req.query.toDate)
          : undefined;

      const result = await auditQueryService.list({
        tenantId: req.auth!.tenantId!,
        branchId,
        action,
        resourceType,
        fromDate,
        toDate,
        page,
        limit,
      });

      res.status(200).json({
        success: true,
        data: result.items,
        meta: {
          page,
          limit,
          total: result.total,
          totalPages: Math.ceil(result.total / limit),
        },
      });
    } catch (err) {
      next(err);
    }
  }
}

export const auditController = new AuditController();