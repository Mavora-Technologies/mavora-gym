import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { tenants, branches } from "./organization";
import { users } from "./security";

export const gymExpenses = pgTable(
  "gym_expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    category: varchar("category", { length: 64 }).notNull(),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    paymentMethod: varchar("payment_method", { length: 32 })
      .notNull()
      .default("bank_transfer"),
    payee: varchar("payee", { length: 160 }),
    approvalStatus: varchar("approval_status", { length: 32 })
      .notNull()
      .default("pending_approval"), // "pending_approval" | "approved" | "rejected"
    submittedByUserId: uuid("submitted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    expenseDate: timestamp("expense_date", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("gym_expenses_tenant_date_idx").on(table.tenantId, table.expenseDate),
  ]
);