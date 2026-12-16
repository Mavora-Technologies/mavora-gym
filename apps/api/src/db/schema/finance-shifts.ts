import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { tenants, branches } from "./organization";
import { users } from "./security";
import { suppliers, purchaseOrders, goodsReceivedNotes } from "./inventory";

export const supplierInvoices = pgTable(
  "supplier_invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    purchaseOrderId: uuid("purchase_order_id").references(() => purchaseOrders.id, {
      onDelete: "set null",
    }),
    grnId: uuid("grn_id").references(() => goodsReceivedNotes.id, {
      onDelete: "set null",
    }),
    invoiceNumber: varchar("invoice_number", { length: 80 }).notNull(),
    totalAmountCents: integer("total_amount_cents").notNull(),
    paidAmountCents: integer("paid_amount_cents").notNull().default(0),
    status: varchar("status", { length: 32 }).notNull().default("unpaid"),
    dueDate: timestamp("due_date", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("supplier_invoices_tenant_num_uq").on(
      table.tenantId,
      table.supplierId,
      table.invoiceNumber
    ),
    index("supplier_invoices_tenant_idx").on(table.tenantId),
  ]
);

export const cashRegisters = pgTable(
  "cash_registers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    terminalCode: varchar("terminal_code", { length: 50 }).notNull(),
    status: varchar("status", { length: 32 }).notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("cash_registers_tenant_branch_idx").on(table.tenantId, table.branchId)]
);

export const shifts = pgTable(
  "shifts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    registerId: uuid("register_id")
      .notNull()
      .references(() => cashRegisters.id, { onDelete: "restrict" }),
    openedByUserId: uuid("opened_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    closedByUserId: uuid("closed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    openingFloatCents: integer("opening_float_cents").notNull().default(0),
    expectedCashCents: integer("expected_cash_cents").notNull().default(0),
    actualCashCents: integer("actual_cash_cents"),
    varianceCents: integer("variance_cents"),
    varianceReason: text("variance_reason"),
    status: varchar("status", { length: 32 }).notNull().default("open"),
    openedAt: timestamp("opened_at", { withTimezone: true }).defaultNow().notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [index("shifts_tenant_status_idx").on(table.tenantId, table.status)]
);