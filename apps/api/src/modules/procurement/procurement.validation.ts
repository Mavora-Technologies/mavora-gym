import { z } from "zod";

export const createSupplierSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2).max(160),
  contactPerson: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email().max(160).optional().or(z.literal("")),
  taxPin: z.string().trim().max(60).optional(),
  paymentTerms: z.string().trim().max(60).default("net_14"),
});

export const createPurchaseOrderSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  supplierId: z.string().uuid(),
  notes: z.string().trim().max(1000).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        orderedQty: z.number().int().positive(),
        unitCostCents: z.number().int().nonnegative(),
      })
    )
    .min(1),
});

export const receiveGoodsSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  receivedRef: z.string().trim().min(2).max(120),
  branchId: z.string().uuid().optional().nullable(),
});

export const createExpenseSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  category: z.string().trim().min(2).max(64),
  description: z.string().trim().min(2).max(1000),
  amount: z.number().positive(),
  paymentMethod: z.string().trim().max(32).default("bank_transfer"),
  payee: z.string().trim().max(160).optional(),
});

export const reviewExpenseSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;
export type ReceiveGoodsInput = z.infer<typeof receiveGoodsSchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type ReviewExpenseInput = z.infer<typeof reviewExpenseSchema>;