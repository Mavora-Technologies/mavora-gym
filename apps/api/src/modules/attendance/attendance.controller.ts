import { Request, Response, NextFunction } from "express";
import { attendanceService } from "./attendance.service";
import {
  scanCheckInSchema,
  manualOverrideSchema,
  checkOutSchema,
  upsertAccessPolicySchema,
  createAccessDeviceSchema,
  updateAccessDeviceSchema,
} from "./attendance.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

export class AttendanceController {
  async scanCheckIn(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = scanCheckInSchema.parse(req.body);
      const data = await attendanceService.validateAndCheckIn(req.auth!, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async manualOverride(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = manualOverrideSchema.parse(req.body);
      const data = await attendanceService.manualOverrideCheckIn(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async checkOut(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = checkOutSchema.parse(req.body);
      const data = await attendanceService.checkOut(req.auth!, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async receptionWorkspace(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await attendanceService.getReceptionWorkspace(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listRecords(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const memberId = typeof req.query.memberId === "string" ? req.query.memberId : undefined;

      const data = await attendanceService.listAttendanceRecords(req.auth!, {
        branchId,
        memberId,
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

  async listEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const decision = typeof req.query.decision === "string" && req.query.decision ? req.query.decision : undefined;

      const data = await attendanceService.listAccessEvents(req.auth!, {
        branchId,
        decision,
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

  async getPolicy(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await attendanceService.getPolicy(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async upsertPolicy(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = upsertAccessPolicySchema.parse(req.body);
      const data = await attendanceService.upsertPolicy(req.auth!, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listDevices(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await attendanceService.listDevices(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async registerDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createAccessDeviceSchema.parse(req.body);
      const data = await attendanceService.registerDevice(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const deviceId = getParam(req.params.deviceId);
      const payload = updateAccessDeviceSchema.parse(req.body);
      const data = await attendanceService.updateDevice(req.auth!, deviceId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const attendanceController = new AttendanceController();