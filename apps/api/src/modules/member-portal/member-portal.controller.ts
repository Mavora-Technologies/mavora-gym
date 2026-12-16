import { Request, Response, NextFunction } from "express";
import { memberPortalService } from "./member-portal.service";
import {
  createLifecycleRequestSchema,
  updateMemberContactSchema,
} from "./member-portal.validation";
import { BadRequestError } from "../../utils/errors";

export class MemberPortalController {
  async overview(req: Request, res: Response, next: NextFunction) {
    try {
      const requestedMemberId =
        typeof req.query.memberId === "string" && req.query.memberId.length > 0
          ? req.query.memberId
          : undefined;
      const data = await memberPortalService.getOverview(req.auth!, requestedMemberId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateContact(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = updateMemberContactSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid contact data");
      }
      const requestedMemberId =
        typeof req.body?.memberId === "string" && req.body.memberId.length > 0
          ? req.body.memberId
          : undefined;
      const data = await memberPortalService.updateContact(
        req.auth!,
        parsed.data,
        req.ip,
        requestedMemberId
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createLifecycleRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message || "Invalid request payload");
      }
      const requestedMemberId =
        typeof req.body?.memberId === "string" && req.body.memberId.length > 0
          ? req.body.memberId
          : undefined;
      const data = await memberPortalService.submitLifecycleRequest(
        req.auth!,
        parsed.data,
        req.ip,
        requestedMemberId
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const memberPortalController = new MemberPortalController();