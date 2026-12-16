import { z } from "zod";

export const createExpenseSchema = z.object({
  branchId: z.string().uuid().optional(),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(3).max(500),
  payee: z.string().trim().max(160).optional().nullable(),
  amount: z.coerce.number().positive(),
  paymentMethod: z.enum(["mpesa", "cash", "card", "bank_transfer"]).default("mpesa"),
  referenceNumber: z.string().trim().max(80).optional().nullable(),
  expenseDate: z.string().optional(),
});

export const updateExpenseStatusSchema = z.object({
  status: z.enum(["approved", "rejected", "paid"]),
});

export const createRegisterSchema = z.object({
  branchId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(40),
});

export const openShiftSchema = z.object({
  registerId: z.string().uuid(),
  openingFloat: z.coerce.number().min(0).default(0),
});

export const recordCashMovementSchema = z.object({
  movementType: z.enum(["cash_in", "cash_out"]),
  amount: z.coerce.number().positive(),
  reason: z.string().trim().min(3).max(400),
});

export const closeShiftSchema = z.object({
  actualCash: z.coerce.number().min(0),
  varianceReason: z.string().trim().max(500).optional().nullable(),
});