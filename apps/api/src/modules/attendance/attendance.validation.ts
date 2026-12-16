import { z } from "zod";

export const scanCheckInSchema = z
  .object({
    qrToken: z.string().trim().min(4).max(160).optional(),
    memberNumber: z.string().trim().min(3).max(60).optional(),
    memberId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    deviceId: z.string().uuid().optional(),
  })
  .refine((d) => Boolean(d.qrToken || d.memberNumber || d.memberId), {
    message: "Provide qrToken, memberNumber, or memberId to validate entry",
  });

export const manualOverrideSchema = z.object({
  memberId: z.string().uuid("Valid memberId is required"),
  branchId: z.string().uuid().optional(),
  deviceId: z.string().uuid().optional(),
  reason: z.string().trim().min(5, "Mandatory audit reason (min 5 chars) is required").max(400),
});

export const checkOutSchema = z
  .object({
    attendanceId: z.string().uuid().optional(),
    memberId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
  })
  .refine((d) => Boolean(d.attendanceId || d.memberId), {
    message: "Provide attendanceId or memberId to check out",
  });

export const upsertAccessPolicySchema = z.object({
  branchId: z.string().uuid().optional(),
  maxOccupancy: z.coerce.number().int().min(1).max(10000),
  duplicateCheckInWindowMinutes: z.coerce.number().int().min(1).max(720),
  autoReconcileHours: z.coerce.number().int().min(1).max(48),
  requireFullPaymentForEntry: z.boolean(),
  allowOfflineFallback: z.boolean().default(false),
});

export const createAccessDeviceSchema = z.object({
  branchId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  deviceCode: z
    .string()
    .trim()
    .min(2)
    .max(48)
    .regex(/^[A-Z0-9_-]+$/i, "Device code may only contain letters, numbers, hyphens, or underscores"),
  deviceType: z.enum([
    "qr_scanner",
    "turnstile",
    "smart_door",
    "rfid_reader",
    "biometric_reader",
  ]),
  protocol: z.enum(["hid_keyboard", "webhook", "rest_api", "mqtt", "unconfigured"]).default("hid_keyboard"),
  endpointUrl: z.string().trim().url().optional().or(z.literal("")).nullable(),
});

export const updateAccessDeviceSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  protocol: z.enum(["hid_keyboard", "webhook", "rest_api", "mqtt", "unconfigured"]).optional(),
  endpointUrl: z.string().trim().url().optional().or(z.literal("")).nullable(),
  status: z.enum(["unconfigured", "active", "offline", "maintenance"]).optional(),
});