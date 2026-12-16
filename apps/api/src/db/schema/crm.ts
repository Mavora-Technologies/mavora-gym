import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  index,
  unique,
  foreignKey,
} from "drizzle-orm/pg-core";
import { tenants, branches } from "./organization";
import { users } from "./security";

export const crmTicketTypeEnum = pgEnum("crm_ticket_type", [
  "feedback",
  "complaint",
  "enquiry",
  "follow_up",
]);

export const crmTicketStatusEnum = pgEnum("crm_ticket_status", [
  "open",
  "in_progress",
  "resolved",
  "closed",
]);

export const notificationChannelEnum = pgEnum("gym_notification_channel", [
  "in_app",
  "sms",
  "email",
  "whatsapp",
]);

export const notificationStatusEnum = pgEnum("gym_notification_status", [
  "queued",
  "sent",
  "failed",
  "read",
]);

export const memberCrmTickets = pgTable(
  "member_crm_tickets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id"),
    memberName: varchar("member_name", { length: 140 }).notNull(),
    memberContact: varchar("member_contact", { length: 140 }),
    ticketType: crmTicketTypeEnum("ticket_type").notNull().default("feedback"),
    subject: varchar("subject", { length: 160 }).notNull(),
    details: text("details").notNull(),
    rating: integer("rating"),
    status: crmTicketStatusEnum("status").notNull().default("open"),
    assignedToUserId: uuid("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("mct_tenant_branch_status_idx").on(table.tenantId, table.branchId, table.status),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "mct_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const memberReferrals = pgTable(
  "member_referrals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    referrerMemberName: varchar("referrer_member_name", { length: 140 }).notNull(),
    referredName: varchar("referred_name", { length: 140 }).notNull(),
    referredPhone: varchar("referred_phone", { length: 60 }),
    status: varchar("status", { length: 40 }).notNull().default("pending"),
    rewardNote: varchar("reward_note", { length: 200 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("mr_tenant_branch_idx").on(table.tenantId, table.branchId),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "mr_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const gymNotifications = pgTable(
  "gym_notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id"),
    recipientName: varchar("recipient_name", { length: 140 }).notNull(),
    recipientDestination: varchar("recipient_destination", { length: 160 }).notNull(),
    channel: notificationChannelEnum("channel").notNull().default("in_app"),
    eventKey: varchar("event_key", { length: 80 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    message: text("message").notNull(),
    status: notificationStatusEnum("status").notNull().default("sent"),
    isRead: boolean("is_read").notNull().default(false),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("gn_tenant_branch_created_idx").on(table.tenantId, table.branchId, table.createdAt),
  ]
);

export const memberRetentionFollowups = pgTable(
  "member_retention_followups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberRef: varchar("member_ref", { length: 140 }).notNull(),
    riskReason: varchar("risk_reason", { length: 120 }).notNull(),
    actionPlan: text("action_plan").notNull(),
    status: varchar("status", { length: 40 }).notNull().default("pending"),
    assignedToUserId: uuid("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("mrf_tenant_branch_member_reason_unique").on(
      table.tenantId,
      table.branchId,
      table.memberRef,
      table.riskReason
    ),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "mrf_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);