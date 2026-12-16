import { z } from "zod";

export const upsertIntegrationSchema = z.object({
  provider: z.enum([
    "daraja_mpesa",
    "etims",
    "sms",
    "email",
    "whatsapp",
    "access_hardware",
  ]),
  branchId: z.string().uuid().optional().nullable(),
  displayName: z.string().trim().min(2).max(120),
  environment: z.enum(["sandbox", "production"]).default("sandbox"),
  isEnabled: z.boolean().default(false),
  credentialsConfigured: z.boolean().default(false),
  settings: z.record(z.string(), z.unknown()).optional().default({}),
});

export const darajaCallbackSchema = z.object({
  tenantId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
  checkoutRequestId: z.string().trim().min(3).max(160),
  resultCode: z.union([z.number(), z.string()]),
  resultDesc: z.string().max(500).optional(),
  amount: z.number().nonnegative(),
  mpesaReceiptNumber: z.string().trim().max(80).optional().nullable(),
  phoneNumber: z.string().trim().max(40).optional().nullable(),
});

export const dispatchNotificationSchema = z.object({
  eventKey: z.string().trim().min(2).max(80),
  dedupeKey: z.string().trim().min(2).max(200),
  channel: z.enum(["in_app", "sms", "email", "whatsapp"]).default("in_app"),
  recipient: z.string().trim().min(1).max(180),
  subject: z.string().trim().max(180).optional(),
  body: z.string().trim().min(1).max(2000),
  branchId: z.string().uuid().optional().nullable(),
});