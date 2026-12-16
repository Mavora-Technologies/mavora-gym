import { z } from "zod";

export const createSupplierSchema = z.object({
  name: z.string().trim().min(2).max(160),
  contactPerson: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().min(7).max(40),
  email: z.string().trim().email().optional().or(z.literal("")).nullable(),
  address: z.string().trim().max(400).optional().nullable(),
  taxPin: z.string().trim().max(64).optional().nullable(),
  paymentTermsDays: z.coerce.number().int().min(0).max(180).default(30),
});

export const createProductSchema = z.object({
  branchId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional().nullable(),
  sku: z.string().trim().min(2).max(64),
  barcode: z.string().trim().max(80).optional().nullable(),
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80).default("Supplements"),
  brand: z.string().trim().max(80).optional().nullable(),
  unitOfMeasure: z.string().trim().min(1).max(32).default("unit"),
  costPrice: z.coerce.number().min(0).default(0),
  sellingPrice: z.coerce.number().min(0),
  reorderLevel: z.coerce.number().int().min(0).default(5),
  openingStock: z.coerce.number().int().min(0).default(0),
});

export const adjustStockSchema = z.object({
  branchId: z.string().uuid().optional(),
  productId: z.string().uuid(),
  movementType: z.enum(["adjustment", "damage", "expiry", "write_off", "customer_return"]),
  quantityDelta: z.coerce.number().int().refine((v) => v !== 0, "Quantity delta cannot be zero"),
  reason: z.string().trim().min(3).max(500),
});

export const createPurchaseOrderSchema = z.object({
  branchId: z.string().uuid().optional(),
  supplierId: z.string().uuid(),
  notes: z.string().trim().max(600).optional().nullable(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantityOrdered: z.coerce.number().int().min(1).max(10000),
        unitCost: z.coerce.number().min(0),
      })
    )
    .min(1, "Include at least one product line item"),
});

export const receivePurchaseOrderSchema = z.object({
  supplierInvoiceRef: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(600).optional().nullable(),
  items: z
    .array(
      z.object({
        purchaseOrderItemId: z.string().uuid(),
        quantityReceivedNow: z.coerce.number().int().min(1).max(10000),
      })
    )
    .min(1, "Specify at least one received item"),
});