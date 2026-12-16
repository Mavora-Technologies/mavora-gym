import { z } from "zod";

export const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(140),
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/i, "Code must be alphanumeric with hyphens or underscores"),
  address: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().email().optional().or(z.literal("")).nullable(),
  isHeadquarters: z.boolean().optional().default(false),
});

export const updateBranchSchema = createBranchSchema.partial();

export const updateBranchStatusSchema = z.object({
  status: z.enum(["active", "inactive", "archived"]),
  reason: z.string().trim().min(3, "Reason is required for status changes").max(300),
});