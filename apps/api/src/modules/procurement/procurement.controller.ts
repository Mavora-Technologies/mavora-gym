// procurement.controller.ts
import { Request, Response, NextFunction } from "express";
import { procurementService } from "./procurement.service";
import {
  createSupplierSchema,
  createPurchaseOrderSchema,
  receiveGoodsSchema,
  createExpenseSchema,
  reviewExpenseSchema,
} from "./procurement.validation";
import { BadRequestError } from "../../utils/errors";

export class ProcurementController {
  async overview(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId =
        typeof req.query.branchId === "string" && req.query.branchId.length > 0
          ? req.query.branchId
          : undefined;
      const data = await procurementService.getOverview(req.auth!, branchId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createSupplier(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createSupplierSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid supplier data");
      }
      const data = await procurementService.createSupplier(req.auth!, parsed.data, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createPurchaseOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createPurchaseOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid purchase order");
      }
      const data = await procurementService.createPurchaseOrder(req.auth!, parsed.data, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async receiveGoods(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = receiveGoodsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid GRN payload");
      }
      const data = await procurementService.receiveGoods(req.auth!, parsed.data, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createExpense(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createExpenseSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid expense payload");
      }
      const data = await procurementService.createExpense(req.auth!, parsed.data, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async reviewExpense(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = reviewExpenseSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid review decision");
      }
      const expenseId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const data = await procurementService.reviewExpense(
        req.auth!,
        expenseId,
        parsed.data,
        req.ip
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const procurementController = new ProcurementController();