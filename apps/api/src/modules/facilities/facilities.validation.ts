import { z } from "zod";

export const createFacilitySchema = z.object({
  branchId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  zoneType: z
    .enum([
      "gym_floor",
      "cardio_zone",
      "strength_zone",
      "studio",
      "functional_zone",
      "locker_spa",
      "other",
    ])
    .default("gym_floor"),
  capacity: z.coerce.number().int().min(1).max(2000).default(30),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const createEquipmentSchema = z.object({
  branchId: z.string().uuid().optional(),
  facilityId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2).max(140),
  assetTag: z.string().trim().min(2).max(60),
  category: z.string().trim().min(2).max(80),
  brand: z.string().trim().max(100).optional().nullable(),
  model: z.string().trim().max(100).optional().nullable(),
  serialNumber: z.string().trim().max(120).optional().nullable(),
  purchaseCost: z.coerce.number().min(0).default(0),
  purchaseDate: z.string().optional().nullable(),
  warrantyExpiresAt: z.string().optional().nullable(),
  nextMaintenanceDueAt: z.string().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const updateEquipmentStatusSchema = z.object({
  status: z.enum(["operational", "under_maintenance", "damaged", "out_of_service", "retired"]),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const createMaintenanceSchema = z.object({
  equipmentId: z.string().uuid(),
  maintenanceType: z.enum(["preventive", "repair", "breakdown", "inspection"]).default("preventive"),
  summary: z.string().trim().min(3).max(500),
  technicianName: z.string().trim().max(140).optional().nullable(),
  cost: z.coerce.number().min(0).default(0),
  scheduledFor: z.string().optional(),
});

export const completeMaintenanceSchema = z.object({
  cost: z.coerce.number().min(0).optional(),
  nextMaintenanceDueAt: z.string().optional().nullable(),
  restoreOperational: z.boolean().default(true),
});

export const createCompensationSchema = z.object({
  branchId: z.string().uuid().optional(),
  staffUserId: z.string().uuid(),
  compensationType: z.enum([
    "salary",
    "trainer_commission",
    "class_stipend",
    "bonus",
    "reimbursement",
  ]),
  periodLabel: z.string().trim().min(2).max(60),
  amount: z.coerce.number().positive(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export const updateCompensationStatusSchema = z.object({
  status: z.enum(["approved", "paid"]),
});