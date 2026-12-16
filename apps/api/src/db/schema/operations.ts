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

export const paymentMethodEnum = pgEnum("payment_method", [
  "mpesa",
  "cash",
  "card",
  "bank_transfer",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "confirmed",
  "failed",
  "refunded",
]);

export const saleStatusEnum = pgEnum("sale_status", [
  "pending",
  "partial",
  "paid",
  "voided",
  "refunded",
]);

export const revenueCategoryEnum = pgEnum("revenue_category", [
  "membership",
  "renewal",
  "daily_pass",
  "personal_training",
  "group_class",
  "retail",
  "other",
]);

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id").notNull(),
    membershipId: uuid("membership_id"),
    checkInMethod: varchar("check_in_method", { length: 32 }).notNull().default("qr"),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }).defaultNow().notNull(),
    checkedOutAt: timestamp("checked_out_at", { withTimezone: true }),
    recordedByUserId: uuid("recorded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    overrideReason: text("override_reason"),
  },
  (table) => [
    index("attendance_tenant_branch_checkin_idx").on(
      table.tenantId,
      table.branchId,
      table.checkedInAt
    ),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "attendance_branch_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "attendance_member_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const trainers = pgTable(
  "trainers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    branchId: uuid("branch_id").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    trainerCode: varchar("trainer_code", { length: 40 }).notNull(),
    firstName: varchar("first_name", { length: 100 }).notNull(),
    lastName: varchar("last_name", { length: 100 }).notNull(),
    phone: varchar("phone", { length: 40 }).notNull(),
    email: varchar("email", { length: 180 }),
    specializations: text("specializations"),
    employmentType: varchar("employment_type", { length: 40 }).notNull().default("full_time"),
    hourlyRateCents: integer("hourly_rate_cents").notNull().default(0),
    commissionPercent: integer("commission_percent").notNull().default(0),
    status: varchar("status", { length: 32 }).notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("trainers_id_tenant_unique").on(table.id, table.tenantId),
    unique("trainers_tenant_code_unique").on(table.tenantId, table.trainerCode),
    index("trainers_tenant_branch_status_idx").on(table.tenantId, table.branchId, table.status),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "trainers_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const fitnessClasses = pgTable(
  "fitness_classes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    trainerId: uuid("trainer_id"),
    name: varchar("name", { length: 140 }).notNull(),
    category: varchar("category", { length: 64 }).notNull(),
    room: varchar("room", { length: 80 }),
    scheduledStart: timestamp("scheduled_start", { withTimezone: true }).notNull(),
    scheduledEnd: timestamp("scheduled_end", { withTimezone: true }).notNull(),
    maxCapacity: integer("max_capacity").notNull().default(20),
    priceCents: integer("price_cents").notNull().default(0),
    status: varchar("status", { length: 32 }).notNull().default("scheduled"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("fitness_classes_id_tenant_unique").on(table.id, table.tenantId),
    index("fitness_classes_tenant_branch_start_idx").on(
      table.tenantId,
      table.branchId,
      table.scheduledStart
    ),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "fitness_classes_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const classBookings = pgTable(
  "class_bookings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    classId: uuid("class_id").notNull(),
    memberId: uuid("member_id").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("confirmed"),
    bookedAt: timestamp("booked_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("class_bookings_tenant_class_idx").on(table.tenantId, table.classId, table.status),
    foreignKey({
      columns: [table.classId, table.tenantId],
      foreignColumns: [fitnessClasses.id, fitnessClasses.tenantId],
      name: "class_bookings_class_tenant_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "class_bookings_member_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 160 }).notNull(),
    sku: varchar("sku", { length: 64 }).notNull(),
    category: varchar("category", { length: 80 }).notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    costPriceCents: integer("cost_price_cents").notNull().default(0),
    reorderThreshold: integer("reorder_threshold").notNull().default(5),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("products_id_tenant_unique").on(table.id, table.tenantId),
    unique("products_tenant_sku_unique").on(table.tenantId, table.sku),
  ]
);

export const inventoryBalances = pgTable(
  "inventory_balances",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    productId: uuid("product_id").notNull(),
    quantityOnHand: integer("quantity_on_hand").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("inventory_tenant_branch_product_unique").on(
      table.tenantId,
      table.branchId,
      table.productId
    ),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "inventory_branch_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.productId, table.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "inventory_product_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const sales = pgTable(
  "sales",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    memberId: uuid("member_id"),
    cashierId: uuid("cashier_id").references(() => users.id, { onDelete: "set null" }),
    receiptNumber: varchar("receipt_number", { length: 64 }).notNull(),
    revenueCategory: revenueCategoryEnum("revenue_category").notNull(),
    subtotalCents: integer("subtotal_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    paidCents: integer("paid_cents").notNull().default(0),
    balanceDueCents: integer("balance_due_cents").notNull().default(0),
    status: saleStatusEnum("status").notNull().default("pending"),
    soldAt: timestamp("sold_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("sales_id_tenant_unique").on(table.id, table.tenantId),
    unique("sales_tenant_receipt_unique").on(table.tenantId, table.receiptNumber),
    index("sales_tenant_branch_sold_idx").on(table.tenantId, table.branchId, table.soldAt),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "sales_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const saleItems = pgTable(
  "sale_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    saleId: uuid("sale_id").notNull(),
    productId: uuid("product_id"),
    description: varchar("description", { length: 200 }).notNull(),
    quantity: integer("quantity").notNull().default(1),
    unitPriceCents: integer("unit_price_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.saleId, table.tenantId],
      foreignColumns: [sales.id, sales.tenantId],
      name: "sale_items_sale_tenant_fk",
    }).onDelete("cascade"),
  ]
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    saleId: uuid("sale_id").notNull(),
    memberId: uuid("member_id"),
    method: paymentMethodEnum("method").notNull(),
    amountCents: integer("amount_cents").notNull(),
    providerReference: varchar("provider_reference", { length: 120 }),
    status: paymentStatusEnum("status").notNull().default("pending"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("payments_tenant_branch_confirmed_idx").on(
      table.tenantId,
      table.branchId,
      table.confirmedAt
    ),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "payments_branch_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.saleId, table.tenantId],
      foreignColumns: [sales.id, sales.tenantId],
      name: "payments_sale_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    saleId: uuid("sale_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    reason: text("reason").notNull(),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    refundedAt: timestamp("refunded_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("refunds_tenant_branch_idx").on(table.tenantId, table.branchId, table.refundedAt),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "refunds_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    category: varchar("category", { length: 80 }).notNull(),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull().default("cash"),
    approvalStatus: varchar("approval_status", { length: 32 }).notNull().default("approved"),
    incurredAt: timestamp("incurred_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("expenses_tenant_branch_incurred_idx").on(
      table.tenantId,
      table.branchId,
      table.incurredAt
    ),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "expenses_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);
