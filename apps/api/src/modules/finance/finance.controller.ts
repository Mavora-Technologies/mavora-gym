import { Request, Response, NextFunction } from "express";
import { financeService } from "./finance.service";
import {
  createExpenseSchema,
  updateExpenseStatusSchema,
  createRegisterSchema,
  openShiftSchema,
  recordCashMovementSchema,
  closeShiftSchema,
} from "./finance.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

function parseQueryRange(query: Request["query"]) {
  return {
    branchId: typeof query.branchId === "string" && query.branchId ? query.branchId : undefined,
    startDate: typeof query.startDate === "string" && query.startDate ? query.startDate : undefined,
    endDate: typeof query.endDate === "string" && query.endDate ? query.endDate : undefined,
  };
}

export class FinanceController {
  async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await financeService.getFinancialSummary(req.auth!, parseQueryRange(req.query));
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listExpenses(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await financeService.listExpenses(req.auth!, parseQueryRange(req.query));
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createExpense(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createExpenseSchema.parse(req.body);
      const data = await financeService.createExpense(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateExpenseStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const expenseId = getParam(req.params.expenseId);
      const payload = updateExpenseStatusSchema.parse(req.body);
      const data = await financeService.updateExpenseStatus(req.auth!, expenseId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listRegisters(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await financeService.listRegisters(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createRegister(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createRegisterSchema.parse(req.body);
      const data = await financeService.createRegister(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listShifts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await financeService.listShifts(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async openShift(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = openShiftSchema.parse(req.body);
      const data = await financeService.openShift(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async recordMovement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const shiftId = getParam(req.params.shiftId);
      const payload = recordCashMovementSchema.parse(req.body);
      const data = await financeService.recordCashMovement(req.auth!, shiftId, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async closeShift(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const shiftId = getParam(req.params.shiftId);
      const payload = closeShiftSchema.parse(req.body);
      const data = await financeService.closeShift(req.auth!, shiftId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const financeController = new FinanceController();