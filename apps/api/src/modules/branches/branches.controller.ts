import { Request, Response, NextFunction } from "express";
import { branchesService } from "./branches.service";
import {
  createBranchSchema,
  updateBranchSchema,
  updateBranchStatusSchema,
} from "./branches.validation";

export class BranchesController {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;
      const status =
        req.query.status === "active" ||
        req.query.status === "inactive" ||
        req.query.status === "archived"
          ? req.query.status
          : undefined;

      const data = await branchesService.listBranches(req.auth!, {
        search,
        status,
        page,
        limit,
      });

      res.status(200).json({
        success: true,
        data: data.items,
        meta: { page, limit, total: data.total, totalPages: Math.ceil(data.total / limit) },
      });
    } catch (err) {
      next(err);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = Array.isArray(req.params.branchId)
        ? req.params.branchId[0]
        : req.params.branchId;
      const branch = await branchesService.getBranch(req.auth!, branchId);
      res.status(200).json({ success: true, data: branch });
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createBranchSchema.parse(req.body);
      const branch = await branchesService.createBranch(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data: branch });
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = Array.isArray(req.params.branchId)
        ? req.params.branchId[0]
        : req.params.branchId;
      const payload = updateBranchSchema.parse(req.body);
      const branch = await branchesService.updateBranch(
        req.auth!,
        branchId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data: branch });
    } catch (err) {
      next(err);
    }
  }

  async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = Array.isArray(req.params.branchId)
        ? req.params.branchId[0]
        : req.params.branchId;
      const payload = updateBranchStatusSchema.parse(req.body);
      const branch = await branchesService.updateStatus(
        req.auth!,
        branchId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data: branch });
    } catch (err) {
      next(err);
    }
  }
}

export const branchesController = new BranchesController();