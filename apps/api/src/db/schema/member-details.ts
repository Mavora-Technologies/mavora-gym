import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";
import { members } from "./memberships";
import { users } from "./security";

export const memberEmergencyContacts = pgTable(
  "member_emergency_contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    memberId: uuid("member_id").notNull(),
    fullName: varchar("full_name", { length: 140 }).notNull(),
    relationship: varchar("relationship", { length: 64 }).notNull(),
    phone: varchar("phone", { length: 40 }).notNull(),
    email: varchar("email", { length: 180 }),
    isPrimary: boolean("is_primary").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("member_emergency_contacts_tenant_member_idx").on(table.tenantId, table.memberId),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "member_emergency_contacts_member_tenant_fk",
    }).onDelete("cascade"),
  ]
);

export const memberDocuments = pgTable(
  "member_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    memberId: uuid("member_id").notNull(),
    documentType: varchar("document_type", { length: 64 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    fileUrl: text("file_url").notNull(),
    uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("member_documents_tenant_member_idx").on(table.tenantId, table.memberId),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "member_documents_member_tenant_fk",
    }).onDelete("cascade"),
  ]
);

export const memberNotes = pgTable(
  "member_notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    memberId: uuid("member_id").notNull(),
    authorUserId: uuid("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    category: varchar("category", { length: 48 }).notNull().default("general"),
    content: text("content").notNull(),
    isRestricted: boolean("is_restricted").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("member_notes_tenant_member_idx").on(table.tenantId, table.memberId),
    foreignKey({
      columns: [table.memberId, table.tenantId],
      foreignColumns: [members.id, members.tenantId],
      name: "member_notes_member_tenant_fk",
    }).onDelete("cascade"),
  ]
);
