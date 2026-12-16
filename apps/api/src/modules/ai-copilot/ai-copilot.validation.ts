import { z } from "zod";

export const copilotQuerySchema = z.object({
  question: z.string().trim().min(2, "Ask a question for Gym AI Copilot").max(1000),
  branchId: z.string().uuid().optional(),
  daysWindow: z.coerce.number().int().min(1).max(365).optional().default(30),
});

export type CopilotQueryInput = z.infer<typeof copilotQuerySchema>;