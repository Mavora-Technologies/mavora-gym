import { z } from "zod";

export const reportTypeEnum = z.enum([
  "memberships",
  "attendance",
  "sales",
  "finance",
  "inventory",
  "equipment",
]);

export const reportQuerySchema = z.object({
  type: reportTypeEnum.default("sales"),
  branchId: z.string().uuid().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  format: z.enum(["json", "csv"]).default("json"),
});

export type ReportType = z.infer<typeof reportTypeEnum>;