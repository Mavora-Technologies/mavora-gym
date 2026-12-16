import { Request, Response, NextFunction } from "express";
import { classesService } from "./classes.service";
import {
  createClassCategorySchema,
  createClassSchema,
  updateClassSchema,
  bookClassSchema,
  updateBookingAttendanceSchema,
} from "./classes.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

export class ClassesController {
  async listCategories(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await classesService.listCategories(req.auth!);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createClassCategorySchema.parse(req.body);
      const data = await classesService.createCategory(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listClasses(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await classesService.listClasses(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createClass(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createClassSchema.parse(req.body);
      const data = await classesService.createClassSchedule(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateClass(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const classId = getParam(req.params.classId);
      const payload = updateClassSchema.parse(req.body);
      const data = await classesService.updateClass(req.auth!, classId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async getRoster(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const classId = getParam(req.params.classId);
      const data = await classesService.getClassRoster(req.auth!, classId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async bookMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const classId = getParam(req.params.classId);
      const payload = bookClassSchema.parse(req.body);
      const data = await classesService.bookOrWaitlistMember(req.auth!, classId, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const bookingId = getParam(req.params.bookingId);
      const payload = updateBookingAttendanceSchema.parse(req.body);
      const data = await classesService.updateBookingAttendance(
        req.auth!,
        bookingId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const classesController = new ClassesController();