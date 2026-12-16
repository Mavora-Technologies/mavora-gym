import { z } from "zod";

export const createClassCategorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(400).optional().nullable(),
  colorHex: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default("#0554F4"),
  defaultCapacity: z.coerce.number().int().min(1).max(500).default(20),
});

export const createClassSchema = z.object({
  branchId: z.string().uuid().optional(),
  trainerId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2).max(140),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional().nullable(),
  room: z.string().trim().max(100).optional().nullable(),
  scheduledStart: z.string().min(8),
  scheduledEnd: z.string().min(8),
  maxCapacity: z.coerce.number().int().min(1).max(500),
  price: z.coerce.number().min(0).default(0),
  recurringRule: z.enum(["none", "daily", "weekly"]).default("none"),
  occurrences: z.coerce.number().int().min(1).max(24).default(1),
});

export const updateClassSchema = z.object({
  trainerId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2).max(140).optional(),
  room: z.string().trim().max(100).optional().nullable(),
  maxCapacity: z.coerce.number().int().min(1).max(500).optional(),
  status: z.enum(["scheduled", "in_progress", "completed", "cancelled"]).optional(),
});

export const bookClassSchema = z.object({
  memberId: z.string().uuid("Valid member is required"),
  notes: z.string().trim().max(400).optional().nullable(),
});

export const updateBookingAttendanceSchema = z.object({
  status: z.enum(["checked_in", "attended", "no_show", "cancelled"]),
});