import { Request, Response, NextFunction } from "express";
import { reportsService } from "./reports.service";
import { reportQuerySchema } from "./reports.validation";

export class ReportsController {
  async getReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = reportQuerySchema.parse({
        type: typeof req.query.type === "string" ? req.query.type : "sales",
        branchId: typeof req.query.branchId === "string" && req.query.branchId ? req.query.branchId : undefined,
        startDate: typeof req.query.startDate === "string" && req.query.startDate ? req.query.startDate : undefined,
        endDate: typeof req.query.endDate === "string" && req.query.endDate ? req.query.endDate : undefined,
        format: typeof req.query.format === "string" ? req.query.format : "json",
      });

      const result = await reportsService.generateReport(req.auth!, parsed, req.ip);

      if (parsed.format === "csv") {
        const csv = reportsService.toCsv(result.columns, result.rows);
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="mavora-${parsed.type}-report.csv"`
        );
        res.status(200).send(csv);
        return;
      }

      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
}

export const reportsController = new ReportsController();