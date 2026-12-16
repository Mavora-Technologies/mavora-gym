import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { tenants, branches } from "./organization";
import { users } from "./security";

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    scope: varchar("scope", { length: 80 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 160 }).notNull(),
    requestHash: varchar("request_hash", { length: 128 }).notNull(),
    statusCode: integer("status_code").notNull().default(200),
    responseBody: jsonb("response_body").$type<Record<string, unknown>>().notNull().default({}),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("idempotency_tenant_scope_key_uq").on(
      table.tenantId,
      table.scope,
      table.idempotencyKey
    ),
    index("idempotency_expires_idx").on(table.expiresAt),
  ]
);

export const paymentCallbackLogs = pgTable(
  "payment_callback_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    provider: varchar("provider", { length: 40 }).notNull(), // "daraja_mpesa" | "etims" | "card_gateway"
    externalRef: varchar("external_ref", { length: 160 }).notNull(),
    paymentId: uuid("payment_id"),
    saleId: uuid("sale_id"),
    expectedAmountCents: integer("expected_amount_cents"),
    receivedAmountCents: integer("received_amount_cents"),
    verificationStatus: varchar("verification_status", { length: 40 }).notNull(), // "verified" | "amount_mismatch" | "unmatched" | "duplicate" | "failed"
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("payment_callbacks_provider_ref_uq").on(table.provider, table.externalRef),
    index("payment_callbacks_tenant_idx").on(table.tenantId, table.processedAt),
  ]
);

export const integrationConfigs = pgTable(
  "integration_configs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    provider: varchar("provider", { length: 48 }).notNull(), // "daraja_mpesa" | "etims" | "sms" | "email" | "whatsapp" | "access_hardware"
    displayName: varchar("display_name", { length: 120 }).notNull(),
    environment: varchar("environment", { length: 24 }).notNull().default("sandbox"),
    isEnabled: boolean("is_enabled").notNull().default(false),
    credentialsConfigured: boolean("credentials_configured").notNull().default(false),
    settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("integration_configs_tenant_branch_provider_uq").on(
      table.tenantId,
      table.branchId,
      table.provider
    ),
    index("integration_configs_tenant_idx").on(table.tenantId),
  ]
);

export const notificationDispatchLogs = pgTable(
  "notification_dispatch_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    eventKey: varchar("event_key", { length: 80 }).notNull(),
    dedupeKey: varchar("dedupe_key", { length: 200 }).notNull(),
    channel: varchar("channel", { length: 32 }).notNull(), // "in_app" | "sms" | "email" | "whatsapp"
    recipient: varchar("recipient", { length: 180 }).notNull(),
    subject: varchar("subject", { length: 180 }),
    body: text("body").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("queued"), // "queued" | "recorded_in_app" | "deferred_no_credentials" | "failed"
    errorDetail: text("error_detail"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("notif_dispatch_tenant_dedupe_uq").on(table.tenantId, table.dedupeKey),
    index("notif_dispatch_tenant_created_idx").on(table.tenantId, table.createdAt),
  ]
);