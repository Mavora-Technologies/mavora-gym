import { z } from "zod";

export const createPlanSchema = z.object({
  planCode: z.string().trim().min(2).max(40).optional(),
  name: z.string().trim().min(2, "Plan name is required").max(140),
  description: z.string().trim().max(500).optional().nullable(),
  planType: z
    .enum([
      "daily",
      "weekly",
      "monthly",
      "quarterly",
      "semi_annual",
      "annual",
      "custom",
      "corporate",
      "student",
      "couple",
      "family",
      "vip",
      "off_peak",
    ])
    .default("monthly"),
  durationDays: z.coerce.number().int().min(1).max(3650),
  price: z.coerce.number().min(0),
  registrationFee: z.coerce.number().min(0).default(0),
  renewalPrice: z.coerce.number().min(0).optional(),
  freezeAllowanceDays: z.coerce.number().int().min(0).max(365).default(0),
  maxFreezeCount: z.coerce.number().int().min(0).max(12).default(1),
  allowAllBranches: z.boolean().default(true),
  permittedBranchIds: z.array(z.string().uuid()).optional().default([]),
  accessStartTime: z.string().regex(/^\d{2}:\d{2}$/).default("05:00"),
  accessEndTime: z.string().regex(/^\d{2}:\d{2}$/).default("22:00"),
  accessDays: z.string().trim().min(3).max(64).default("mon,tue,wed,thu,fri,sat,sun"),
  classBookingLimit: z.coerce.number().int().min(0).nullable().optional(),
  ptSessionsIncluded: z.coerce.number().int().min(0).default(0),
  guestPassesIncluded: z.coerce.number().int().min(0).default(0),
  cancellationPolicy: z.string().trim().max(500).optional().nullable(),
  taxRatePercent: z.coerce.number().int().min(0).max(100).default(16),
});

export const updatePlanSchema = createPlanSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createSubscriptionSchema = z.object({
  memberId: z.string().uuid("Valid member is required"),
  planId: z.string().uuid("Valid membership plan is required"),
  branchId: z.string().uuid().optional(),
  startDate: z.string().optional(),
  autoRenew: z.boolean().default(false),
  discountAmount: z.coerce.number().min(0).default(0),
  payment: z
    .object({
      method: z.enum(["mpesa", "cash", "card", "bank_transfer"]),
      amount: z.coerce.number().positive(),
      providerReference: z.string().trim().min(3).max(120).optional(),
      confirmImmediately: z.boolean().default(false),
    })
    .optional(),
});

export const confirmSubscriptionPaymentSchema = z.object({
  method: z.enum(["mpesa", "cash", "card", "bank_transfer"]),
  amount: z.coerce.number().positive(),
  providerReference: z.string().trim().min(3, "Payment reference is required").max(120),
});

export const renewSubscriptionSchema = z.object({
  planId: z.string().uuid().optional(),
  discountAmount: z.coerce.number().min(0).default(0),
  payment: z
    .object({
      method: z.enum(["mpesa", "cash", "card", "bank_transfer"]),
      amount: z.coerce.number().positive(),
      providerReference: z.string().trim().min(3).max(120).optional(),
      confirmImmediately: z.boolean().default(false),
    })
    .optional(),
});

export const freezeSubscriptionSchema = z.object({
  freezeStartDate: z.string().min(8, "Freeze start date is required"),
  freezeEndDate: z.string().min(8, "Freeze end date is required"),
  reason: z.string().trim().min(5, "Freeze reason is required").max(400),
});

export const cancelSubscriptionSchema = z.object({
  reason: z.string().trim().min(5, "Cancellation reason is required").max(400),
  refundEligibleAmount: z.coerce.number().min(0).default(0),
});