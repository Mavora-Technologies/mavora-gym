import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  timestamp,
  unique,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";
import { branches } from "./organization";
import { users } from "./security";
import { members, membershipPlans, memberships } from "./memberships";

export const freezeStatusEnum = pgEnum("freeze_status", [
  "pending",
  "approved",
  "rejected",
  "completed",
  "cancelled",
]);

export const membershipPlanBranches = pgTable(
  "membership_plan_branches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    planId: uuid("plan_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("plan_branches_unique").on(table.tenantId, table.planId, table.branchId),
    foreignKey({
      columns: [table.planId, table.tenantId],
      foreignColumns: [membershipPlans.id, membershipPlans.tenantId],
      name: "plan_branches_plan_tenant_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "plan_branches_branch_tenant_fk",
    }).onDelete("cascade"),
  ]
);

export const membershipRenewals = pgTable(
  "membership_renewals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id").notNull(),
    previousMembershipId: uuid("previous_membership_id").notNull(),
    newMembershipId: uuid("new_membership_id").notNull(),
    planId: uuid("plan_id").notNull(),
    saleId: uuid("sale_id"),
    renewalAmountCents: integer("renewal_amount_cents").notNull(),
    renewedByUserId: uuid("renewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    renewedAt: timestamp("renewed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("membership_renewals_tenant_member_idx").on(table.tenantId, table.memberId),
    foreignKey({
      columns: [table.previousMembershipId, table.tenantId],
      foreignColumns: [memberships.id, memberships.tenantId],
      name: "renewals_prev_membership_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.newMembershipId, table.tenantId],
      foreignColumns: [memberships.id, memberships.tenantId],
      name: "renewals_new_membership_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "renewals_member_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const membershipFreezes = pgTable(
  "membership_freezes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    freezeStartDate: timestamp("freeze_start_date", { withTimezone: true }).notNull(),
    freezeEndDate: timestamp("freeze_end_date", { withTimezone: true }).notNull(),
    freezeDays: integer("freeze_days").notNull(),
    previousEndDate: timestamp("previous_end_date", { withTimezone: true }).notNull(),
    revisedEndDate: timestamp("revised_end_date", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
    status: freezeStatusEnum("status").notNull().default("approved"),
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    resumedAt: timestamp("resumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("membership_freezes_tenant_membership_idx").on(table.tenantId, table.membershipId),
    foreignKey({
      columns: [table.membershipId, table.tenantId],
      foreignColumns: [memberships.id, memberships.tenantId],
      name: "freezes_membership_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "freezes_member_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const membershipCancellations = pgTable(
  "membership_cancellations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    reason: text("reason").notNull(),
    outstandingBalanceCents: integer("outstanding_balance_cents").notNull().default(0),
    refundEligibleCents: integer("refund_eligible_cents").notNull().default(0),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("membership_cancellations_tenant_membership_idx").on(
      table.tenantId,
      table.membershipId
    ),
    foreignKey({
      columns: [table.membershipId, table.tenantId],
      foreignColumns: [memberships.id, memberships.tenantId],
      name: "cancellations_membership_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "cancellations_member_tenant_fk",
    }).onDelete("restrict"),
  ]
);