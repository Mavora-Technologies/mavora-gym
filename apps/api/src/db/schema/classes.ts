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
import { tenants, branches } from "./organization";
import { users } from "./security";
import { members } from "./memberships";
import { fitnessClasses } from "./operations";

export const waitlistStatusEnum = pgEnum("waitlist_status", [
  "waiting",
  "promoted",
  "cancelled",
  "expired",
]);

export const classCategories = pgTable(
  "class_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 100 }).notNull(),
    slug: varchar("slug", { length: 100 }).notNull(),
    description: text("description"),
    colorHex: varchar("color_hex", { length: 16 }).notNull().default("#0554F4"),
    defaultCapacity: integer("default_capacity").notNull().default(20),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("class_categories_tenant_slug_unique").on(table.tenantId, table.slug),
    index("class_categories_tenant_active_idx").on(table.tenantId, table.isActive),
  ]
);

export const classWaitlists = pgTable(
  "class_waitlists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    classId: uuid("class_id").notNull(),
    memberId: uuid("member_id").notNull(),
    position: integer("position").notNull(),
    status: waitlistStatusEnum("status").notNull().default("waiting"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
    promotedAt: timestamp("promoted_at", { withTimezone: true }),
    promotedByUserId: uuid("promoted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("class_waitlists_class_status_pos_idx").on(
      table.tenantId,
      table.classId,
      table.status,
      table.position
    ),
    index("class_waitlists_member_idx").on(table.tenantId, table.memberId),
    foreignKey({
      columns: [table.classId, table.tenantId],
      foreignColumns: [fitnessClasses.id, fitnessClasses.tenantId],
      name: "waitlist_class_tenant_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "waitlist_member_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "waitlist_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);