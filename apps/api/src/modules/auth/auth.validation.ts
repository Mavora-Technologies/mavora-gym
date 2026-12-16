import { z } from "zod";

export const registerOrganizationSchema = z.object({
  organizationName: z.string().trim().min(2, "Gym name is required").max(160),
  organizationEmail: z.string().trim().email("Valid business email is required"),
  organizationPhone: z.string().trim().min(7, "Business phone is required").max(40),
  kraPin: z.string().trim().max(40).optional().or(z.literal("")),
  branchName: z.string().trim().min(2, "Primary branch name is required").max(140),
  branchCode: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Z0-9_-]+$/i, "Branch code may only contain letters, numbers, hyphens, or underscores")
    .default("HQ-01"),
  branchCity: z.string().trim().max(100).optional(),
  branchAddress: z.string().trim().max(300).optional(),
  ownerFirstName: z.string().trim().min(2, "Owner first name is required").max(100),
  ownerLastName: z.string().trim().min(2, "Owner last name is required").max(100),
  ownerEmail: z.string().trim().email("Valid owner email is required"),
  ownerPhone: z.string().trim().min(7, "Owner phone is required").max(40),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .regex(/[A-Z]/, "Password must include an uppercase letter")
    .regex(/[a-z]/, "Password must include a lowercase letter")
    .regex(/[0-9]/, "Password must include a number"),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});