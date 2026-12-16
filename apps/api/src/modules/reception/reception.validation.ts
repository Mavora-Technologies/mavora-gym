import { z } from "zod";

export const validateQrOrCheckinSchema = z.object({
  tokenOrQuery: z.string().trim().min(1).max(200),
  branchId: z.string().uuid().optional().nullable(),
  recordCheckin: z.boolean().default(true),
});

export const quickBookClassSchema = z.object({
  memberId: z.string().uuid(),
  classId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
});

export type ValidateQrOrCheckinInput = z.infer<typeof validateQrOrCheckinSchema>;
export type QuickBookClassInput = z.infer<typeof quickBookClassSchema>;