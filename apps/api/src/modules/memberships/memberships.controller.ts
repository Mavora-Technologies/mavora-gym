import { Request, Response, NextFunction } from "express";
import { membershipsService } from "./memberships.service";
import {
  createPlanSchema,
  updatePlanSchema,
  createSubscriptionSchema,
  confirmSubscriptionPaymentSchema,
  renewSubscriptionSchema,
  freezeSubscriptionSchema,
  cancelSubscriptionSchema,
} from "./memberships.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

export class MembershipsController {
  async listPlans(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const activeOnly = req.query.activeOnly === "true";
      const data = await membershipsService.listPlans(req.auth!, activeOnly);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createPlanSchema.parse(req.body);
      const data = await membershipsService.createPlan(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updatePlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const planId = getParam(req.params.planId);
      const payload = updatePlanSchema.parse(req.body);
      const data = await membershipsService.updatePlan(req.auth!, planId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listSubscriptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const memberId = typeof req.query.memberId === "string" ? req.query.memberId : undefined;

      const data = await membershipsService.listSubscriptions(req.auth!, {
        status,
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

  async createSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createSubscriptionSchema.parse(req.body);
      const data = await membershipsService.createSubscription(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async confirmPayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const membershipId = getParam(req.params.membershipId);
      const payload = confirmSubscriptionPaymentSchema.parse(req.body);
      const data = await membershipsService.confirmSubscriptionPayment(
        req.auth!,
        membershipId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async renewSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const membershipId = getParam(req.params.membershipId);
      const payload = renewSubscriptionSchema.parse(req.body);
      const data = await membershipsService.renewSubscription(
        req.auth!,
        membershipId,
        payload,
        req.ip
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async freezeSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const membershipId = getParam(req.params.membershipId);
      const payload = freezeSubscriptionSchema.parse(req.body);
      const data = await membershipsService.freezeSubscription(
        req.auth!,
        membershipId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async unfreezeSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const membershipId = getParam(req.params.membershipId);
      const data = await membershipsService.unfreezeSubscription(req.auth!, membershipId, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async cancelSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const membershipId = getParam(req.params.membershipId);
      const payload = cancelSubscriptionSchema.parse(req.body);
      const data = await membershipsService.cancelSubscription(
        req.auth!,
        membershipId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async runExpirySweep(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await membershipsService.runExpirySweep(req.auth!, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const membershipsController = new MembershipsController();