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
import { branches } from "./organization";
import { users } from "./security";
import { members } from "./memberships";

export const accessDecisionEnum = pgEnum("access_decision", [
  "ACCESS_GRANTED",
  "MEMBERSHIP_EXPIRED",
  "MEMBERSHIP_FROZEN",
  "MEMBERSHIP_SUSPENDED",
  "OUTSTANDING_PAYMENT_RESTRICTION",
  "UNAUTHORIZED_BRANCH",
  "OUTSIDE_PERMITTED_HOURS",
  "MEMBERSHIP_NOT_YET_ACTIVE",
  "INVALID_QR_CODE",
  "DUPLICATE_ENTRY_ATTEMPT",
  "MANUAL_REVIEW_REQUIRED",
]);

export const accessDeviceTypeEnum = pgEnum("access_device_type", [
  "qr_scanner",
  "turnstile",
  "smart_door",
  "rfid_reader",
  "biometric_reader",
]);

export const accessDeviceStatusEnum = pgEnum("access_device_status", [
  "unconfigured",
  "active",
  "offline",
  "maintenance",
]);

export const accessPolicies = pgTable(
  "access_policies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    maxOccupancy: integer("max_occupancy").notNull().default(120),
    duplicateCheckInWindowMinutes: integer("duplicate_check_in_window_minutes")
      .notNull()
      .default(15),
    autoReconcileHours: integer("auto_reconcile_hours").notNull().default(6),
    requireFullPaymentForEntry: boolean("require_full_payment_for_entry")
      .notNull()
      .default(true),
    allowOfflineFallback: boolean("allow_offline_fallback").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("access_policies_tenant_branch_unique").on(table.tenantId, table.branchId),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "access_policies_branch_tenant_fk",
    }).onDelete("cascade"),
  ]
);

export const accessDevices = pgTable(
  "access_devices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    deviceCode: varchar("device_code", { length: 48 }).notNull(),
    deviceType: accessDeviceTypeEnum("device_type").notNull().default("qr_scanner"),
    protocol: varchar("protocol", { length: 48 }).notNull().default("hid_keyboard"),
    endpointUrl: text("endpoint_url"),
    status: accessDeviceStatusEnum("status").notNull().default("unconfigured"),
    lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("access_devices_id_tenant_unique").on(table.id, table.tenantId),
    unique("access_devices_tenant_code_unique").on(table.tenantId, table.deviceCode),
    index("access_devices_tenant_branch_idx").on(table.tenantId, table.branchId),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "access_devices_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const accessEvents = pgTable(
  "access_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id"),
    membershipId: uuid("membership_id"),
    deviceId: uuid("device_id"),
    attendanceRecordId: uuid("attendance_record_id"),
    presentedTokenHash: varchar("presented_token_hash", { length: 128 }),
    accessMethod: varchar("access_method", { length: 32 }).notNull().default("qr"),
    decision: accessDecisionEnum("decision").notNull(),
    denialReason: text("denial_reason"),
    processedByUserId: uuid("processed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("access_events_id_tenant_unique").on(table.id, table.tenantId),
    index("access_events_tenant_branch_occurred_idx").on(
      table.tenantId,
      table.branchId,
      table.occurredAt
    ),
    index("access_events_tenant_decision_idx").on(table.tenantId, table.decision),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "access_events_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const accessOverrides = pgTable(
  "access_overrides",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id").notNull(),
    accessEventId: uuid("access_event_id").notNull(),
    attendanceRecordId: uuid("attendance_record_id").notNull(),
    authorizedByUserId: uuid("authorized_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("access_overrides_tenant_branch_idx").on(table.tenantId, table.branchId),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "access_overrides_branch_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "access_overrides_member_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.accessEventId, table.tenantId],
      foreignColumns: [accessEvents.id, accessEvents.tenantId],
      name: "access_overrides_event_tenant_fk",
    }).onDelete("restrict"),
  ]
);