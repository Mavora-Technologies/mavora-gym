// ai-copilot.controller.ts
import { Request, Response, NextFunction } from "express";
import { aiCopilotService } from "./ai-copilot.service";
import { copilotQuerySchema } from "./ai-copilot.validation";
import { BadRequestError } from "../../utils/errors";

export class AiCopilotController {
  async query(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = copilotQuerySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid Copilot query");
      }
      const data = await aiCopilotService.ask(req.auth!, parsed.data, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async history(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId =
        typeof req.query.branchId === "string" && req.query.branchId.length > 0
          ? req.query.branchId
          : undefined;
      const data = await aiCopilotService.history(req.auth!, branchId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const aiCopilotController = new AiCopilotController();