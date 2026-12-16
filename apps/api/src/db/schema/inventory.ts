import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  unique,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";
import { tenants, branches } from "./organization";
import { users } from "./security";

export const stockMovementTypeEnum = pgEnum("stock_movement_type", [
  "opening_balance",
  "purchase_receipt",
  "retail_sale",
  "customer_return",
  "supplier_return",
  "transfer_in",
  "transfer_out",
  "adjustment",
  "damage",
  "expiry",
  "write_off",
  "reversal",
]);

export const purchaseOrderStatusEnum = pgEnum("purchase_order_status", [
  "draft",
  "pending_approval",
  "approved",
  "partially_received",
  "received",
  "cancelled",
]);

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 160 }).notNull(),
    contactPerson: varchar("contact_person", { length: 120 }),
    phone: varchar("phone", { length: 40 }).notNull(),
    email: varchar("email", { length: 160 }),
    address: text("address"),
    taxPin: varchar("tax_pin", { length: 64 }),
    paymentTermsDays: integer("payment_terms_days").notNull().default(30),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("suppliers_id_tenant_unique").on(table.id, table.tenantId),
    index("suppliers_tenant_active_idx").on(table.tenantId, table.isActive),
  ]
);

export const retailProducts = pgTable(
  "retail_products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    supplierId: uuid("supplier_id"),
    sku: varchar("sku", { length: 64 }).notNull(),
    barcode: varchar("barcode", { length: 80 }),
    name: varchar("name", { length: 160 }).notNull(),
    category: varchar("category", { length: 80 }).notNull().default("Supplements"),
    brand: varchar("brand", { length: 80 }),
    unitOfMeasure: varchar("unit_of_measure", { length: 32 }).notNull().default("unit"),
    costPriceCents: integer("cost_price_cents").notNull().default(0),
    sellingPriceCents: integer("selling_price_cents").notNull(),
    reorderLevel: integer("reorder_level").notNull().default(5),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("retail_products_id_tenant_unique").on(table.id, table.tenantId),
    unique("retail_products_tenant_sku_unique").on(table.tenantId, table.sku),
    index("retail_products_tenant_cat_idx").on(table.tenantId, table.category),
  ]
);

export const branchStockBalances = pgTable(
  "branch_stock_balances",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    productId: uuid("product_id").notNull(),
    quantityOnHand: integer("quantity_on_hand").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("branch_stock_tenant_branch_prod_unique").on(
      table.tenantId,
      table.branchId,
      table.productId
    ),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "bsb_branch_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.productId, table.tenantId],
      foreignColumns: [retailProducts.id, retailProducts.tenantId],
      name: "bsb_product_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    productId: uuid("product_id").notNull(),
    movementType: stockMovementTypeEnum("movement_type").notNull(),
    quantityDelta: integer("quantity_delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    referenceType: varchar("reference_type", { length: 48 }),
    referenceId: uuid("reference_id"),
    reason: text("reason"),
    performedByUserId: uuid("performed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("stock_movements_tenant_prod_idx").on(
      table.tenantId,
      table.productId,
      table.createdAt
    ),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "sm_branch_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.productId, table.tenantId],
      foreignColumns: [retailProducts.id, retailProducts.tenantId],
      name: "sm_product_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    supplierId: uuid("supplier_id").notNull(),
    poNumber: varchar("po_number", { length: 48 }).notNull(),
    status: purchaseOrderStatusEnum("status").notNull().default("approved"),
    totalCostCents: integer("total_cost_cents").notNull().default(0),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("po_id_tenant_unique").on(table.id, table.tenantId),
    unique("po_tenant_number_unique").on(table.tenantId, table.poNumber),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "po_branch_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.supplierId, table.tenantId],
      foreignColumns: [suppliers.id, suppliers.tenantId],
      name: "po_supplier_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const purchaseOrderItems = pgTable(
  "purchase_order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    purchaseOrderId: uuid("purchase_order_id").notNull(),
    productId: uuid("product_id").notNull(),
    quantityOrdered: integer("quantity_ordered").notNull(),
    quantityReceived: integer("quantity_received").notNull().default(0),
    unitCostCents: integer("unit_cost_cents").notNull(),
    lineTotalCents: integer("line_total_cents").notNull(),
  },
  (table) => [
    index("poi_po_idx").on(table.tenantId, table.purchaseOrderId),
    foreignKey({
      columns: [table.purchaseOrderId, table.tenantId],
      foreignColumns: [purchaseOrders.id, purchaseOrders.tenantId],
      name: "poi_po_tenant_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.productId, table.tenantId],
      foreignColumns: [retailProducts.id, retailProducts.tenantId],
      name: "poi_product_tenant_fk",
    }).onDelete("restrict"),
  ]
);

export const goodsReceivedNotes = pgTable(
  "goods_received_notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    purchaseOrderId: uuid("purchase_order_id").notNull(),
    grnNumber: varchar("grn_number", { length: 48 }).notNull(),
    supplierInvoiceRef: varchar("supplier_invoice_ref", { length: 80 }),
    notes: text("notes"),
    receivedByUserId: uuid("received_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("grn_tenant_number_unique").on(table.tenantId, table.grnNumber),
    foreignKey({
      columns: [table.purchaseOrderId, table.tenantId],
      foreignColumns: [purchaseOrders.id, purchaseOrders.tenantId],
      name: "grn_po_tenant_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.branchId, table.tenantId],
      foreignColumns: [branches.id, branches.tenantId],
      name: "grn_branch_tenant_fk",
    }).onDelete("restrict"),
  ]
);