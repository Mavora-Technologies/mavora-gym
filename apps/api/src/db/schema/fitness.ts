import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  numeric,
  timestamp,
  unique,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";
import { tenants, branches } from "./organization";
import { users } from "./security";
import { members } from "./memberships";
import { trainers } from "./operations";

export const assignmentStatusEnum = pgEnum("assignment_status", [
  "active",
  "completed",
  "transferred",
  "cancelled",
]);

export const ptPackageStatusEnum = pgEnum("pt_package_status", [
  "pending",
  "active",
  "completed",
  "expired",
  "cancelled",
]);

export const ptSessionStatusEnum = pgEnum("pt_session_status", [
  "scheduled",
  "completed",
  "cancelled",
  "no_show",
]);

export const commissionStatusEnum = pgEnum("commission_status", [
  "pending",
  "approved",
  "paid",
  "voided",
]);

export const workoutPlanStatusEnum = pgEnum("workout_plan_status", [
  "active",
  "completed",
  "paused",
  "archived",
]);

export const trainerAvailability = pgTable(
  "trainer_availability",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    trainerId: uuid("trainer_id").notNull(),
    dayOfWeek: varchar("day_of_week", { length: 12 }).notNull(),
    startTime: varchar("start_time", { length: 10 }).notNull(),
    endTime: varchar("end_time", { length: 10 }).notNull(),
    isAvailable: boolean("is_available").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("trainer_avail_tenant_trainer_day_unique").on(
      table.tenantId,
      table.trainerId,
      table.dayOfWeek
    ),
    foreignKey({
      columns: [table.trainerId, table.tenantId],
      foreignColumns: [trainers.id, trainers.tenantId],
      name: "trainer_avail_trainer_tenant_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "trainer_avail_branch_tenant_fk",
    }).onDelete("cascade"),
  ]
);

export const trainerMemberAssignments = pgTable(
  "trainer_member_assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    trainerId: uuid("trainer_id").notNull(),
    memberId: uuid("member_id").notNull(),
    assignedByUserId: uuid("assigned_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    goalSummary: text("goal_summary"),
    status: assignmentStatusEnum("status").notNull().default("active"),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    index("trainer_assignments_tenant_trainer_idx").on(
      table.tenantId,
      table.trainerId,
      table.status
    ),
    index("trainer_assignments_tenant_member_idx").on(
      table.tenantId,
      table.memberId,
      table.status
    ),
    foreignKey({
      columns: [table.trainerId, table.tenantId],
      foreignColumns: [trainers.id, trainers.tenantId],
      name: "trainer_assignments_trainer_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "trainer_assignments_member_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "trainer_assignments_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const trainingPackages = pgTable(
  "training_packages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id").notNull(),
    trainerId: uuid("trainer_id").notNull(),
    saleId: uuid("sale_id"),
    packageName: varchar("package_name", { length: 140 }).notNull(),
    totalSessions: integer("total_sessions").notNull(),
    completedSessions: integer("completed_sessions").notNull().default(0),
    priceCents: integer("price_cents").notNull(),
    paymentStatus: varchar("payment_status", { length: 24 }).notNull().default("unpaid"),
    status: ptPackageStatusEnum("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("training_packages_id_tenant_unique").on(table.id, table.tenantId),
    index("training_packages_tenant_member_idx").on(table.tenantId, table.memberId),
    index("training_packages_tenant_trainer_idx").on(table.tenantId, table.trainerId),
    foreignKey({
      columns: [table.trainerId, table.tenantId],
      foreignColumns: [trainers.id, trainers.tenantId],
      name: "training_packages_trainer_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "training_packages_member_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "training_packages_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const trainingSessions = pgTable(
  "training_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    trainerId: uuid("trainer_id").notNull(),
    memberId: uuid("member_id").notNull(),
    packageId: uuid("package_id"),
    sessionType: varchar("session_type", { length: 40 }).notNull().default("one_on_one"),
    scheduledStart: timestamp("scheduled_start", { withTimezone: true }).notNull(),
    scheduledEnd: timestamp("scheduled_end", { withTimezone: true }).notNull(),
    feeCents: integer("fee_cents").notNull().default(0),
    status: ptSessionStatusEnum("status").notNull().default("scheduled"),
    notes: text("notes"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("training_sessions_id_tenant_unique").on(table.id, table.tenantId),
    index("training_sessions_tenant_trainer_start_idx").on(
      table.tenantId,
      table.trainerId,
      table.scheduledStart
    ),
    index("training_sessions_tenant_member_start_idx").on(
      table.tenantId,
      table.memberId,
      table.scheduledStart
    ),
    foreignKey({
      columns: [table.trainerId, table.tenantId],
      foreignColumns: [trainers.id, trainers.tenantId],
      name: "training_sessions_trainer_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "training_sessions_member_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "training_sessions_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const trainerCommissions = pgTable(
  "trainer_commissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    trainerId: uuid("trainer_id").notNull(),
    sessionId: uuid("session_id"),
    packageId: uuid("package_id"),
    sourceType: varchar("source_type", { length: 40 }).notNull().default("pt_session"),
    basisAmountCents: integer("basis_amount_cents").notNull(),
    commissionRatePercent: integer("commission_rate_percent").notNull(),
    commissionAmountCents: integer("commission_amount_cents").notNull(),
    status: commissionStatusEnum("status").notNull().default("pending"),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("trainer_commissions_tenant_trainer_status_idx").on(
      table.tenantId,
      table.trainerId,
      table.status
    ),
    foreignKey({
      columns: [table.trainerId, table.tenantId],
      foreignColumns: [trainers.id, trainers.tenantId],
      name: "trainer_commissions_trainer_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "trainer_commissions_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const exercises = pgTable(
  "exercises",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 140 }).notNull(),
    category: varchar("category", { length: 64 }).notNull(),
    muscleGroup: varchar("muscle_group", { length: 80 }).notNull(),
    equipmentRequired: varchar("equipment_required", { length: 120 }),
    difficulty: varchar("difficulty", { length: 32 }).notNull().default("intermediate"),
    instructions: text("instructions").notNull(),
    mediaUrl: text("media_url"),
    safetyNotes: text("safety_notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("exercises_id_tenant_unique").on(table.id, table.tenantId),
    index("exercises_tenant_category_idx").on(table.tenantId, table.category),
  ]
);

export const workoutPlans = pgTable(
  "workout_plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id").notNull(),
    trainerId: uuid("trainer_id"),
    title: varchar("title", { length: 160 }).notNull(),
    category: varchar("category", { length: 64 }).notNull().default("strength"),
    goal: text("goal"),
    weeklySchedule: varchar("weekly_schedule", { length: 120 }).default("Mon, Wed, Fri"),
    startDate: timestamp("start_date", { withTimezone: true }).defaultNow().notNull(),
    endDate: timestamp("end_date", { withTimezone: true }),
    status: workoutPlanStatusEnum("status").notNull().default("active"),
    trainerNotes: text("trainer_notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("workout_plans_id_tenant_unique").on(table.id, table.tenantId),
    index("workout_plans_tenant_member_idx").on(table.tenantId, table.memberId, table.status),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "workout_plans_member_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "workout_plans_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const workoutPlanExercises = pgTable(
  "workout_plan_exercises",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    workoutPlanId: uuid("workout_plan_id").notNull(),
    exerciseId: uuid("exercise_id").notNull(),
    dayLabel: varchar("day_label", { length: 64 }).notNull().default("Day 1"),
    sortOrder: integer("sort_order").notNull().default(1),
    sets: integer("sets").notNull().default(3),
    reps: varchar("reps", { length: 40 }).notNull().default("10-12"),
    weightKg: varchar("weight_kg", { length: 32 }),
    durationMinutes: integer("duration_minutes"),
    restSeconds: integer("rest_seconds").notNull().default(60),
    notes: text("notes"),
  },
  (table) => [
    index("workout_plan_exercises_plan_idx").on(table.tenantId, table.workoutPlanId),
    foreignKey({
      columns: [table.workoutPlanId, table.tenantId],
      foreignColumns: [workoutPlans.id, workoutPlans.tenantId],
      name: "wpe_plan_tenant_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.exerciseId, table.tenantId],
      foreignColumns: [exercises.id, exercises.tenantId],
      name: "wpe_exercise_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const fitnessAssessments = pgTable(
  "fitness_assessments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id").notNull(),
    trainerId: uuid("trainer_id"),
    assessedAt: timestamp("assessed_at", { withTimezone: true }).defaultNow().notNull(),
    weightKg: numeric("weight_kg", { precision: 6, scale: 2 }),
    heightCm: numeric("height_cm", { precision: 5, scale: 2 }),
    bmi: numeric("bmi", { precision: 5, scale: 2 }),
    bodyFatPercent: numeric("body_fat_percent", { precision: 5, scale: 2 }),
    chestCm: numeric("chest_cm", { precision: 5, scale: 2 }),
    waistCm: numeric("waist_cm", { precision: 5, scale: 2 }),
    hipsCm: numeric("hips_cm", { precision: 5, scale: 2 }),
    strengthNotes: text("strength_notes"),
    enduranceNotes: text("endurance_notes"),
    flexibilityNotes: text("flexibility_notes"),
    fitnessGoals: text("fitness_goals"),
    progressNotes: text("progress_notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("fitness_assessments_tenant_member_idx").on(
      table.tenantId,
      table.memberId,
      table.assessedAt
    ),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "fitness_assessments_member_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "fitness_assessments_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);
