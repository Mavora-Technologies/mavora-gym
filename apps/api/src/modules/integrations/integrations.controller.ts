// integrations.controller.ts
import { Request, Response, NextFunction } from "express";
import { integrationsService } from "./integrations.service";
import {
  upsertIntegrationSchema,
  darajaCallbackSchema,
  dispatchNotificationSchema,
} from "./integrations.validation";
import { BadRequestError } from "../../utils/errors";

export class IntegrationsController {
  async listConfigs(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId =
        typeof req.query.branchId === "string" && req.query.branchId.length > 0
          ? req.query.branchId
          : undefined;
      const data = await integrationsService.listConfigs(req.auth!, branchId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async upsertConfig(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = upsertIntegrationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid integration config");
      }
      const data = await integrationsService.upsertConfig(req.auth!, parsed.data, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async darajaCallback(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = darajaCallbackSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid callback payload");
      }
      const data = await integrationsService.handleDarajaCallback(parsed.data, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listCallbackLogs(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId =
        typeof req.query.branchId === "string" && req.query.branchId.length > 0
          ? req.query.branchId
          : undefined;
      const data = await integrationsService.listCallbackLogs(req.auth!, branchId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async dispatchNotification(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = dispatchNotificationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid notification payload");
      }
      const data = await integrationsService.dispatchNotification(req.auth!, parsed.data, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listNotifications(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId =
        typeof req.query.branchId === "string" && req.query.branchId.length > 0
          ? req.query.branchId
          : undefined;
      const data = await integrationsService.listNotifications(req.auth!, branchId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async runSweep(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId =
        typeof req.body?.branchId === "string" && req.body.branchId.length > 0
          ? req.body.branchId
          : undefined;
      const data = await integrationsService.runAutomationSweep(req.auth!, branchId, req.ip);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const integrationsController = new IntegrationsController();