import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
  unique,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";
import { tenants, branches } from "./organization";
import { users } from "./security";

export const memberStatusEnum = pgEnum("member_status", [
  "active",
  "expired",
  "frozen",
  "suspended",
  "cancelled",
  "pending",
  "archived",
]);

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "active",
  "expired",
  "frozen",
  "cancelled",
  "pending",
]);

export const subscriptionPaymentStatusEnum = pgEnum("subscription_payment_status", [
  "unpaid",
  "partial",
  "paid",
]);

export const members = pgTable(
  "members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    branchId: uuid("branch_id").notNull(),
    memberNumber: varchar("member_number", { length: 40 }).notNull(),
    qrToken: varchar("qr_token", { length: 96 }).notNull(),
    firstName: varchar("first_name", { length: 100 }).notNull(),
    lastName: varchar("last_name", { length: 100 }).notNull(),
    gender: varchar("gender", { length: 24 }),
    dateOfBirth: timestamp("date_of_birth", { withTimezone: true }),
    phone: varchar("phone", { length: 40 }).notNull(),
    email: varchar("email", { length: 180 }),
    address: text("address"),
    photoUrl: text("photo_url"),
    referralSource: varchar("referral_source", { length: 80 }),
    medicalNotes: text("medical_notes"),
    safetyNotes: text("safety_notes"),
    agreementSigned: boolean("agreement_signed").notNull().default(false),
    termsAccepted: boolean("terms_accepted").notNull().default(false),
    privacyConsent: boolean("privacy_consent").notNull().default(false),
    status: memberStatusEnum("status").notNull().default("pending"),
    registeredAt: timestamp("registered_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("members_id_tenant_unique").on(table.id, table.tenantId),
    unique("members_tenant_number_unique").on(table.tenantId, table.memberNumber),
    unique("members_qr_token_unique").on(table.qrToken),
    index("members_tenant_branch_status_idx").on(table.tenantId, table.branchId, table.status),
    index("members_tenant_registered_idx").on(table.tenantId, table.registeredAt),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "members_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const membershipPlans = pgTable(
  "membership_plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    planCode: varchar("plan_code", { length: 40 }),
    name: varchar("name", { length: 140 }).notNull(),
    description: text("description"),
    planType: varchar("plan_type", { length: 48 }).notNull().default("monthly"),
    durationDays: integer("duration_days").notNull().default(30),
    priceCents: integer("price_cents").notNull(),
    registrationFeeCents: integer("registration_fee_cents").notNull().default(0),
    renewalPriceCents: integer("renewal_price_cents").notNull(),
    freezeAllowanceDays: integer("freeze_allowance_days").notNull().default(0),
    maxFreezeCount: integer("max_freeze_count").notNull().default(1),
    allowAllBranches: boolean("allow_all_branches").notNull().default(true),
    accessStartTime: varchar("access_start_time", { length: 10 }).notNull().default("05:00"),
    accessEndTime: varchar("access_end_time", { length: 10 }).notNull().default("22:00"),
    accessDays: varchar("access_days", { length: 64 }).notNull().default("mon,tue,wed,thu,fri,sat,sun"),
    classBookingLimit: integer("class_booking_limit"),
    ptSessionsIncluded: integer("pt_sessions_included").notNull().default(0),
    guestPassesIncluded: integer("guest_passes_included").notNull().default(0),
    cancellationPolicy: text("cancellation_policy"),
    taxRatePercent: integer("tax_rate_percent").notNull().default(16),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("membership_plans_id_tenant_unique").on(table.id, table.tenantId),
    index("membership_plans_tenant_active_idx").on(table.tenantId, table.isActive),
  ]
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id").notNull(),
    planId: uuid("plan_id").notNull(),
    previousMembershipId: uuid("previous_membership_id"),
    saleId: uuid("sale_id"),
    startDate: timestamp("start_date", { withTimezone: true }).notNull(),
    endDate: timestamp("end_date", { withTimezone: true }).notNull(),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    pricePaidCents: integer("price_paid_cents").notNull().default(0),
    totalDueCents: integer("total_due_cents").notNull().default(0),
    paymentStatus: subscriptionPaymentStatusEnum("payment_status").notNull().default("unpaid"),
    status: subscriptionStatusEnum("status").notNull().default("pending"),
    autoRenew: boolean("auto_renew").notNull().default(false),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("memberships_id_tenant_unique").on(table.id, table.tenantId),
    index("memberships_tenant_branch_status_idx").on(table.tenantId, table.branchId, table.status),
    index("memberships_tenant_end_date_idx").on(table.tenantId, table.endDate),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "memberships_branch_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "memberships_member_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.planId, table.tenantId],
      foreignColumns: [membershipPlans.id, membershipPlans.tenantId],
      name: "memberships_plan_tenant_fk",
    }).onDelete("restrict"),
  ]
);