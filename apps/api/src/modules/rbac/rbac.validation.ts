import { z } from "zod";

export const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  permissionCodes: z.array(z.string()).default([]),
});

export const updateRolePermissionsSchema = z.object({
  permissionCodes: z.array(z.string()),
});

export const createStaffSchema = z.object({
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(40).optional(),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .regex(/[A-Z]/, "Must include an uppercase letter")
    .regex(/[0-9]/, "Must include a number"),
  roleId: z.string().uuid("Valid role ID is required"),
  branchIds: z.array(z.string().uuid()).min(1, "Assign at least one branch"),
});

export const updateStaffAccessSchema = z.object({
  roleId: z.string().uuid().optional(),
  branchIds: z.array(z.string().uuid()).min(1).optional(),
  status: z.enum(["active", "suspended", "deactivated"]).optional(),
  reason: z.string().trim().max(300).optional(),
});