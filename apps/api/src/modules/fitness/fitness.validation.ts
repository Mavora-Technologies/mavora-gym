import { z } from "zod";

export const createTrainerSchema = z.object({
  branchId: z.string().uuid().optional(),
  userId: z.string().uuid().optional().nullable(),
  trainerCode: z.string().trim().min(2).max(40).optional(),
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(7).max(40),
  email: z.string().trim().email().optional().or(z.literal("")).nullable(),
  specializations: z.string().trim().max(400).optional().nullable(),
  employmentType: z.enum(["full_time", "part_time", "contract", "freelance"]).default("full_time"),
  hourlyRate: z.coerce.number().min(0).default(0),
  commissionPercent: z.coerce.number().int().min(0).max(100).default(15),
});

export const updateTrainerSchema = createTrainerSchema.partial().extend({
  status: z.enum(["active", "on_leave", "inactive"]).optional(),
});

export const setTrainerAvailabilitySchema = z.object({
  slots: z
    .array(
      z.object({
        dayOfWeek: z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
        isAvailable: z.boolean().default(true),
      })
    )
    .min(1)
    .max(7),
});

export const assignTrainerSchema = z.object({
  trainerId: z.string().uuid(),
  memberId: z.string().uuid(),
  goalSummary: z.string().trim().max(500).optional().nullable(),
});

export const createPtPackageSchema = z.object({
  memberId: z.string().uuid(),
  trainerId: z.string().uuid(),
  packageName: z.string().trim().min(2).max(140),
  totalSessions: z.coerce.number().int().min(1).max(200),
  price: z.coerce.number().min(0),
  durationDays: z.coerce.number().int().min(1).max(365).default(60),
  payment: z
    .object({
      method: z.enum(["mpesa", "cash", "card", "bank_transfer"]),
      amount: z.coerce.number().positive(),
      providerReference: z.string().trim().min(3).max(120).optional(),
      confirmImmediately: z.boolean().default(false),
    })
    .optional(),
});

export const schedulePtSessionSchema = z.object({
  trainerId: z.string().uuid(),
  memberId: z.string().uuid(),
  packageId: z.string().uuid().optional().nullable(),
  sessionType: z.enum(["one_on_one", "package_session", "assessment"]).default("one_on_one"),
  scheduledStart: z.string().min(8),
  scheduledEnd: z.string().min(8),
  fee: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(600).optional().nullable(),
});

export const updatePtSessionStatusSchema = z.object({
  status: z.enum(["completed", "cancelled", "no_show"]),
  notes: z.string().trim().max(600).optional().nullable(),
});

export const createExerciseSchema = z.object({
  name: z.string().trim().min(2).max(140),
  category: z.enum(["strength", "cardio", "hypertrophy", "mobility", "core", "functional"]),
  muscleGroup: z.string().trim().min(2).max(80),
  equipmentRequired: z.string().trim().max(120).optional().nullable(),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]).default("intermediate"),
  instructions: z.string().trim().min(5).max(2000),
  mediaUrl: z.string().trim().url().optional().or(z.literal("")).nullable(),
  safetyNotes: z.string().trim().max(800).optional().nullable(),
});

export const createWorkoutPlanSchema = z.object({
  memberId: z.string().uuid(),
  trainerId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(64).default("strength"),
  goal: z.string().trim().max(500).optional().nullable(),
  weeklySchedule: z.string().trim().max(120).default("Mon, Wed, Fri"),
  endDate: z.string().optional().nullable(),
  trainerNotes: z.string().trim().max(1000).optional().nullable(),
  exercises: z
    .array(
      z.object({
        exerciseId: z.string().uuid(),
        dayLabel: z.string().trim().min(1).max(64).default("Day 1"),
        sets: z.coerce.number().int().min(1).max(20).default(3),
        reps: z.string().trim().min(1).max(40).default("10-12"),
        weightKg: z.string().trim().max(32).optional().nullable(),
        durationMinutes: z.coerce.number().int().min(1).max(240).optional().nullable(),
        restSeconds: z.coerce.number().int().min(0).max(600).default(60),
        notes: z.string().trim().max(400).optional().nullable(),
      })
    )
    .min(1, "Include at least one exercise from the Exercise Library"),
});

export const createFitnessAssessmentSchema = z.object({
  memberId: z.string().uuid(),
  trainerId: z.string().uuid().optional().nullable(),
  weightKg: z.coerce.number().positive().max(500).optional().nullable(),
  heightCm: z.coerce.number().positive().max(300).optional().nullable(),
  bodyFatPercent: z.coerce.number().min(1).max(75).optional().nullable(),
  chestCm: z.coerce.number().positive().max(300).optional().nullable(),
  waistCm: z.coerce.number().positive().max(300).optional().nullable(),
  hipsCm: z.coerce.number().positive().max(300).optional().nullable(),
  strengthNotes: z.string().trim().max(800).optional().nullable(),
  enduranceNotes: z.string().trim().max(800).optional().nullable(),
  flexibilityNotes: z.string().trim().max(800).optional().nullable(),
  fitnessGoals: z.string().trim().max(800).optional().nullable(),
  progressNotes: z.string().trim().max(1000).optional().nullable(),
});