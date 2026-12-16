import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { dashboardService, DatePreset } from "./dashboard.service";

const dashboardQuerySchema = z.object({
  preset: z
    .enum([
      "today",
      "yesterday",
      "past_7_days",
      "past_30_days",
      "this_week",
      "last_week",
      "this_month",
      "last_month",
      "this_quarter",
      "this_year",
      "custom",
    ])
    .default("this_month"),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  branchId: z.string().uuid().optional(),
  revenueCategory: z.string().optional(),
  paymentMethod: z.enum(["mpesa", "cash", "card", "bank_transfer"]).optional(),
});

export class DashboardController {
  async overview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = dashboardQuerySchema.parse(req.query);
      const data = await dashboardService.getOverview(req.auth!, {
        preset: query.preset as DatePreset,
        fromDate: query.fromDate,
        toDate: query.toDate,
        branchId: query.branchId,
        revenueCategory: query.revenueCategory,
        paymentMethod: query.paymentMethod,
      });
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const dashboardController = new DashboardController();
