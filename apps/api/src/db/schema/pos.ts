import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  jsonb,
  timestamp,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";
import { branches } from "./organization";
import { users } from "./security";

export const refundStatusEnum = pgEnum("pos_refund_status", [
  "pending_approval",
  "approved",
  "rejected",
  "processed",
]);

export const posSuspendedCarts = pgTable(
  "pos_suspended_carts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    cashierId: uuid("cashier_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    memberId: uuid("member_id"),
    label: varchar("label", { length: 120 }).notNull(),
    cartPayload: jsonb("cart_payload").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("parked"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("pos_suspended_tenant_branch_idx").on(table.tenantId, table.branchId, table.status),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "suspended_cart_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const posRefunds = pgTable(
  "pos_refunds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    saleId: uuid("sale_id").notNull(),
    memberId: uuid("member_id"),
    requestedByUserId: uuid("requested_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    refundMethod: varchar("refund_method", { length: 32 }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    reason: text("reason").notNull(),
    status: refundStatusEnum("status").notNull().default("pending_approval"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (table) => [
    index("pos_refunds_tenant_sale_idx").on(table.tenantId, table.saleId),
    index("pos_refunds_sale_idx").on(table.saleId),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "pos_refund_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);