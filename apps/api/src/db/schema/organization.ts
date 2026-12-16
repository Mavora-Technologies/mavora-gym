import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  jsonb,
  integer,
  unique,
  uniqueIndex,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";

export const tenantStatusEnum = pgEnum("tenant_status", [
  "active",
  "suspended",
  "pending",
  "deactivated",
]);

export const saasPlanEnum = pgEnum("saas_plan", [
  "starter",
  "growth",
  "enterprise",
]);

export const branchStatusEnum = pgEnum("branch_status", [
  "active",
  "inactive",
  "archived",
]);

export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    slug: varchar("slug", { length: 120 }).notNull(),
    email: varchar("email", { length: 180 }).notNull(),
    phone: varchar("phone", { length: 40 }).notNull(),
    kraPin: varchar("kra_pin", { length: 40 }),
    currency: varchar("currency", { length: 10 }).notNull().default("KES"),
    timezone: varchar("timezone", { length: 64 }).notNull().default("Africa/Nairobi"),
    logoUrl: text("logo_url"),
    status: tenantStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("tenants_slug_unique").on(table.slug),
    index("tenants_status_idx").on(table.status),
  ]
);

export const tenantSubscriptions = pgTable(
  "tenant_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    plan: saasPlanEnum("plan").notNull().default("growth"),
    status: varchar("status", { length: 32 }).notNull().default("trialing"),
    maxBranches: integer("max_branches").notNull().default(5),
    maxStaff: integer("max_staff").notNull().default(50),
    startsAt: timestamp("starts_at", { withTimezone: true }).defaultNow().notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("tenant_subscriptions_tenant_idx").on(table.tenantId)]
);

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 140 }).notNull(),
    code: varchar("code", { length: 32 }).notNull(),
    address: text("address"),
    city: varchar("city", { length: 100 }),
    phone: varchar("phone", { length: 40 }),
    email: varchar("email", { length: 180 }),
    isHeadquarters: boolean("is_headquarters").notNull().default(false),
    status: branchStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("branches_id_tenant_unique").on(table.id, table.tenantId),
    unique("branches_tenant_code_unique").on(table.tenantId, table.code),
    index("branches_tenant_status_idx").on(table.tenantId, table.status),
  ]
);

export const branchSettings = pgTable(
  "branch_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    operatingHours: jsonb("operating_hours")
      .$type<Record<string, { open: string; close: string; closed?: boolean }>>()
      .notNull()
      .default({
        monday: { open: "05:30", close: "21:30" },
        tuesday: { open: "05:30", close: "21:30" },
        wednesday: { open: "05:30", close: "21:30" },
        thursday: { open: "05:30", close: "21:30" },
        friday: { open: "05:30", close: "21:30" },
        saturday: { open: "06:30", close: "20:00" },
        sunday: { open: "07:00", close: "18:00" },
      }),
    allowCrossBranchCheckIn: boolean("allow_cross_branch_check_in").notNull().default(false),
    duplicateCheckInMinutes: integer("duplicate_check_in_minutes").notNull().default(15),
    taxRatePercent: integer("tax_rate_percent").notNull().default(16),
    receiptFooter: text("receipt_footer").default("Thank you for training with Fitness By Mavora."),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("branch_settings_tenant_branch_uidx").on(table.tenantId, table.branchId),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "branch_settings_branch_tenant_fk",
    }).onDelete("cascade"),
  ]
);