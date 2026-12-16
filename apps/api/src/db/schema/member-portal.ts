import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { tenants, branches } from "./organization";
import { users } from "./security";

export const memberLifecycleRequests = pgTable(
  "member_lifecycle_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    memberId: uuid("member_id").notNull(),
    requestType: varchar("request_type", { length: 32 }).notNull(), // "freeze" | "cancel" | "enquiry"
    status: varchar("status", { length: 32 }).notNull().default("pending"), // "pending" | "approved" | "rejected"
    reason: text("reason").notNull(),
    requestedStartDate: timestamp("requested_start_date", { withTimezone: true }),
    requestedEndDate: timestamp("requested_end_date", { withTimezone: true }),
    staffNotes: text("staff_notes"),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("member_lifecycle_req_tenant_member_idx").on(
      table.tenantId,
      table.memberId,
      table.createdAt
    ),
    index("member_lifecycle_req_status_idx").on(table.tenantId, table.status),
  ]
);