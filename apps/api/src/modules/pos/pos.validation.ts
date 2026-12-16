import { z } from "zod";

export const openShiftSchema = z.object({
  branchId: z.string().uuid().optional(),
  registerId: z.string().uuid(),
  openingFloatCents: z.coerce.number().int().min(0),
});

export const closeShiftSchema = z.object({
  actualCashCents: z.coerce.number().int().min(0),
  cashSalesCents: z.coerce.number().int().min(0).optional(),
  cashInflowsCents: z.coerce.number().int().min(0).default(0),
  cashRefundsCents: z.coerce.number().int().min(0).default(0),
  authorizedCashOutflowsCents: z.coerce.number().int().min(0).default(0),
  varianceReason: z.string().trim().max(500).optional().nullable(),
});

export const checkoutRetailSchema = z.object({
  branchId: z.string().uuid().optional(),
  shiftId: z.string().uuid().optional(),
  memberId: z.string().uuid().optional().nullable(),
  paymentMethod: z.enum(["cash", "mpesa", "card", "bank_transfer"]).default("cash"),
  paymentReference: z.string().trim().max(120).optional().nullable(),
  discountCents: z.coerce.number().int().min(0).default(0),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.coerce.number().int().min(1).max(10000),
      })
    )
    .min(1, "Cart must contain at least one retail product"),
});

export const checkoutSchema = z.object({
  branchId: z.string().uuid().optional(),
  memberId: z.string().uuid().optional().nullable(),
  revenueCategory: z.string().trim().min(1).default("supplements_gear"),
  subtotal: z.coerce.number().min(0).default(0),
  discount: z.coerce.number().min(0).default(0),
  total: z.coerce.number().min(0).default(0),
  paid: z.coerce.number().min(0).default(0),
  balanceDue: z.coerce.number().min(0).default(0),
  paymentMethod: z.enum(["cash", "mpesa", "card", "bank_transfer"]).default("mpesa"),
  paymentReference: z.string().trim().max(120).optional().nullable(),
  items: z
    .array(
      z.object({
        kind: z.string().trim().min(1).default("product"),
        productId: z.string().uuid().optional(),
        name: z.string().trim().min(1),
        sku: z.string().trim().optional().nullable(),
        unitPrice: z.coerce.number().min(0),
        quantity: z.coerce.number().int().min(1),
        lineTotal: z.coerce.number().min(0).optional(),
      })
    )
    .min(1),
});

export const suspendCartSchema = z.object({
  branchId: z.string().uuid().optional(),
  memberId: z.string().uuid().optional().nullable(),
  label: z.string().trim().max(120).optional().nullable(),
  items: z.array(z.record(z.unknown())).min(1),
});

export const createRefundSchema = z.object({
  saleId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  reason: z.string().trim().min(2).max(500),
});