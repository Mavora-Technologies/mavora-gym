// reception.controller.ts
import { Request, Response, NextFunction } from "express";
import { receptionService } from "./reception.service";
import {
  validateQrOrCheckinSchema,
  quickBookClassSchema,
} from "./reception.validation";
import { BadRequestError } from "../../utils/errors";

export class ReceptionController {
  async overview(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId =
        typeof req.query.branchId === "string" && req.query.branchId.length > 0
          ? req.query.branchId
          : undefined;
      const search =
        typeof req.query.search === "string" ? req.query.search : undefined;
      const data = await receptionService.getDeskOverview(req.auth!, branchId, search);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async checkinOrValidate(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = validateQrOrCheckinSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid QR/check-in payload");
      }
      const data = await receptionService.validateQrOrCheckin(
        req.auth!,
        parsed.data,
        req.ip
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async quickBookClass(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = quickBookClassSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid class booking payload");
      }
      const data = await receptionService.quickBookClass(req.auth!, parsed.data, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const receptionController = new ReceptionController();