import { Request, Response, NextFunction } from "express";
import { posService } from "./pos.service";
import {
  checkoutSchema,
  suspendCartSchema,
  createRefundSchema,
  openShiftSchema,
  closeShiftSchema,
  checkoutRetailSchema,
} from "./pos.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

export class PosController {
  async checkout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = checkoutSchema.parse(req.body);
      const data = await posService.checkout(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async checkoutRetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = checkoutRetailSchema.parse(req.body);
      const data = await posService.checkoutRetail(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listSales(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await posService.listSales(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async suspendCart(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = suspendCartSchema.parse(req.body);
      const data = await posService.suspendCart(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listSuspendedCarts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await posService.listSuspendedCarts(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async recoverSuspendedCart(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const cartId = getParam(req.params.cartId);
      const data = await posService.recoverSuspendedCart(req.auth!, cartId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createRefund(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createRefundSchema.parse(req.body);
      const data = await posService.createRefund(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listRefunds(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await posService.listRefunds(req.auth!);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listRegisters(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await posService.listRegisters(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listShifts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await posService.listShifts(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async openShift(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = openShiftSchema.parse(req.body);
      const data = await posService.openShift(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async closeShift(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const shiftId = getParam(req.params.shiftId);
      const payload = closeShiftSchema.parse(req.body);
      const data = await posService.closeShift(req.auth!, shiftId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const posController = new PosController();