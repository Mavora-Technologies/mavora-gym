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

export const expenseStatusEnum = pgEnum("finance_expense_status", [
  "pending_approval",
  "approved",
  "rejected",
  "paid",
]);

export const shiftStatusEnum = pgEnum("cash_shift_status", [
  "open",
  "closed",
  "reconciled",
]);

export const cashMovementTypeEnum = pgEnum("cash_movement_type", [
  "cash_in",
  "cash_out",
]);

export const operationalExpenses = pgTable(
  "operational_expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    category: varchar("category", { length: 80 }).notNull(),
    description: text("description").notNull(),
    payee: varchar("payee", { length: 160 }),
    amountCents: integer("amount_cents").notNull(),
    paymentMethod: varchar("payment_method", { length: 32 }).notNull().default("mpesa"),
    referenceNumber: varchar("reference_number", { length: 80 }),
    expenseDate: timestamp("expense_date", { withTimezone: true }).defaultNow().notNull(),
    status: expenseStatusEnum("status").notNull().default("pending_approval"),
    submittedByUserId: uuid("submitted_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("op_expenses_tenant_branch_idx").on(table.tenantId, table.branchId, table.expenseDate),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "op_expenses_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const cashRegisters = pgTable(
  "cash_registers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    branchId: uuid("branch_id").notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    code: varchar("code", { length: 40 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("cash_registers_id_tenant_unique").on(table.id, table.tenantId),
    unique("cash_registers_tenant_code_unique").on(table.tenantId, table.code),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "cr_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const cashShifts = pgTable(
  "cash_shifts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    registerId: uuid("register_id").notNull(),
    cashierId: uuid("cashier_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: shiftStatusEnum("status").notNull().default("open"),
    openingFloatCents: integer("opening_float_cents").notNull().default(0),
    cashSalesCents: integer("cash_sales_cents").notNull().default(0),
    cashInflowsCents: integer("cash_inflows_cents").notNull().default(0),
    cashRefundsCents: integer("cash_refunds_cents").notNull().default(0),
    cashOutflowsCents: integer("cash_outflows_cents").notNull().default(0),
    expectedCashCents: integer("expected_cash_cents").notNull().default(0),
    actualCashCents: integer("actual_cash_cents"),
    varianceCents: integer("variance_cents"),
    varianceReason: text("variance_reason"),
    openedAt: timestamp("opened_at", { withTimezone: true }).defaultNow().notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    unique("cash_shifts_id_tenant_unique").on(table.id, table.tenantId),
    index("cash_shifts_tenant_branch_status_idx").on(table.tenantId, table.branchId, table.status),
    foreignKey({
      columns: [table.registerId, table.tenantId],
      foreignColumns: [cashRegisters.id, cashRegisters.tenantId],
      name: "cs_register_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "cs_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const cashShiftMovements = pgTable(
  "cash_shift_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    shiftId: uuid("shift_id").notNull(),
    movementType: cashMovementTypeEnum("movement_type").notNull(),
    amountCents: integer("amount_cents").notNull(),
    reason: text("reason").notNull(),
    recordedByUserId: uuid("recorded_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("csm_shift_idx").on(table.tenantId, table.shiftId),
    foreignKey({
      columns: [table.shiftId, table.tenantId],
      foreignColumns: [cashShifts.id, cashShifts.tenantId],
      name: "csm_shift_tenant_fk",
    }).onDelete("cascade"),
  ]
);