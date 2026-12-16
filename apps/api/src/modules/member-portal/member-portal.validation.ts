import { z } from "zod";

export const createLifecycleRequestSchema = z.object({
  requestType: z.enum(["freeze", "cancel", "enquiry"]),
  reason: z.string().trim().min(3).max(1000),
  requestedStartDate: z.string().optional().nullable(),
  requestedEndDate: z.string().optional().nullable(),
});

export const updateMemberContactSchema = z.object({
  phone: z.string().trim().min(5).max(40).optional(),
  email: z.string().trim().email().max(160).optional(),
  address: z.string().trim().max(300).optional(),
  emergencyContactName: z.string().trim().max(120).optional(),
  emergencyContactPhone: z.string().trim().max(40).optional(),
});

export type CreateLifecycleRequestInput = z.infer<typeof createLifecycleRequestSchema>;
export type UpdateMemberContactInput = z.infer<typeof updateMemberContactSchema>;