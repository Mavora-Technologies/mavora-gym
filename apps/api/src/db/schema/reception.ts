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

export const frontDeskActivityLogs = pgTable(
  "front_desk_activity_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    memberId: uuid("member_id"),
    actionType: varchar("action_type", { length: 48 }).notNull(), // "qr_checkin" | "quick_book_class" | "member_lookup"
    summary: text("summary").notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("front_desk_activity_tenant_created_idx").on(
      table.tenantId,
      table.createdAt
    ),
  ]
);