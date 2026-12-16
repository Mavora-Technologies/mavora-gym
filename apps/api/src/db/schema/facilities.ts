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

export const equipmentStatusEnum = pgEnum("gym_equipment_status", [
  "operational",
  "under_maintenance",
  "damaged",
  "out_of_service",
  "retired",
]);

export const maintenanceTypeEnum = pgEnum("equipment_maintenance_type", [
  "preventive",
  "repair",
  "breakdown",
  "inspection",
]);

export const maintenanceStatusEnum = pgEnum("equipment_maintenance_status", [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
]);

export const compensationTypeEnum = pgEnum("staff_compensation_type", [
  "salary",
  "trainer_commission",
  "class_stipend",
  "bonus",
  "reimbursement",
]);

export const compensationStatusEnum = pgEnum("staff_compensation_status", [
  "pending",
  "approved",
  "paid",
]);

export const gymFacilities = pgTable(
  "gym_facilities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    branchId: uuid("branch_id").notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    zoneType: varchar("zone_type", { length: 60 }).notNull().default("gym_floor"),
    capacity: integer("capacity").notNull().default(30),
    isActive: boolean("is_active").notNull().default(true),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("gym_facilities_id_tenant_unique").on(table.id, table.tenantId),
    unique("gym_facilities_branch_name_unique").on(table.branchId, table.name),
    index("gym_facilities_tenant_branch_idx").on(table.tenantId, table.branchId),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "gf_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const gymEquipment = pgTable(
  "gym_equipment",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    facilityId: uuid("facility_id"),
    name: varchar("name", { length: 140 }).notNull(),
    assetTag: varchar("asset_tag", { length: 60 }).notNull(),
    category: varchar("category", { length: 80 }).notNull(),
    brand: varchar("brand", { length: 100 }),
    model: varchar("model", { length: 100 }),
    serialNumber: varchar("serial_number", { length: 120 }),
    purchaseCostCents: integer("purchase_cost_cents").notNull().default(0),
    purchaseDate: timestamp("purchase_date", { withTimezone: true }),
    warrantyExpiresAt: timestamp("warranty_expires_at", { withTimezone: true }),
    lastMaintainedAt: timestamp("last_maintained_at", { withTimezone: true }),
    nextMaintenanceDueAt: timestamp("next_maintenance_due_at", { withTimezone: true }),
    status: equipmentStatusEnum("status").notNull().default("operational"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("gym_equipment_id_tenant_unique").on(table.id, table.tenantId),
    unique("gym_equipment_tenant_tag_unique").on(table.tenantId, table.assetTag),
    index("gym_equipment_tenant_branch_status_idx").on(
      table.tenantId,
      table.branchId,
      table.status
    ),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "ge_branch_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.facilityId, table.tenantId],
      foreignColumns: [gymFacilities.id, gymFacilities.tenantId],
      name: "ge_facility_tenant_fk",
    }).onDelete("set null"),
  ]
);

export const equipmentMaintenanceLogs = pgTable(
  "equipment_maintenance_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    equipmentId: uuid("equipment_id").notNull(),
    maintenanceType: maintenanceTypeEnum("maintenance_type").notNull().default("preventive"),
    status: maintenanceStatusEnum("status").notNull().default("scheduled"),
    summary: text("summary").notNull(),
    technicianName: varchar("technician_name", { length: 140 }),
    costCents: integer("cost_cents").notNull().default(0),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    reportedByUserId: uuid("reported_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("eml_tenant_equipment_idx").on(table.tenantId, table.equipmentId, table.status),
    foreignKey({
      columns: [table.equipmentId, table.tenantId],
      foreignColumns: [gymEquipment.id, gymEquipment.tenantId],
      name: "eml_equipment_tenant_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "eml_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const staffCompensationRecords = pgTable(
  "staff_compensation_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    staffUserId: uuid("staff_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    compensationType: compensationTypeEnum("compensation_type").notNull(),
    periodLabel: varchar("period_label", { length: 60 }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    notes: text("notes"),
    status: compensationStatusEnum("status").notNull().default("pending"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("scr_tenant_branch_period_idx").on(table.tenantId, table.branchId, table.periodLabel),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "scr_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);