import { Request, Response, NextFunction } from "express";
import { crmService } from "./crm.service";
import {
  createTicketSchema,
  updateTicketStatusSchema,
  createReferralSchema,
  sendNotificationSchema,
  createRetentionTaskSchema,
  resolveRetentionTaskSchema,
} from "./crm.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

export class CrmController {
  async listTickets(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await crmService.listTickets(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createTicket(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createTicketSchema.parse(req.body);
      const data = await crmService.createTicket(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateTicketStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ticketId = getParam(req.params.ticketId);
      const payload = updateTicketStatusSchema.parse(req.body);
      const data = await crmService.updateTicketStatus(req.auth!, ticketId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listReferrals(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await crmService.listReferrals(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createReferral(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createReferralSchema.parse(req.body);
      const data = await crmService.createReferral(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listNotifications(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await crmService.listNotifications(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async dispatchNotification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = sendNotificationSchema.parse(req.body);
      const data = await crmService.dispatchNotification(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async markNotificationRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const notificationId = getParam(req.params.notificationId);
      const data = await crmService.markNotificationRead(req.auth!, notificationId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listRetentionTasks(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await crmService.listRetentionTasks(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createRetentionTask(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createRetentionTaskSchema.parse(req.body);
      const data = await crmService.createRetentionTask(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateRetentionTaskStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const taskId = getParam(req.params.taskId);
      const payload = resolveRetentionTaskSchema.parse(req.body);
      const data = await crmService.updateRetentionTaskStatus(req.auth!, taskId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const crmController = new CrmController();