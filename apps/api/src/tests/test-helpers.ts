import crypto from "crypto";
import { sql } from "drizzle-orm";
import { db } from "../db";

function randomHex(bytes = 4): string {
  return crypto.randomBytes(bytes).toString("hex");
}

function randomDigits(length = 8): string {
  const num = crypto.randomInt(0, 10 ** length);
  return String(num).padStart(length, "0");
}

export function buildEphemeralPassword(): string {
  return `Aa1!${randomHex(8)}`;
}

export function buildEphemeralOrgPayload() {
  const tag = randomHex(5);
  return {
    organizationName: `Org-${tag}`,
    organizationEmail: `org-${tag}@${tag}.invalid`,
    organizationPhone: `+2547${randomDigits(8)}`,
    branchName: `Branch-${tag}`,
    branchCode: `BR-${tag.slice(0, 6).toUpperCase()}`,
    branchCity: `City-${tag.slice(0, 4)}`,
    ownerFirstName: `OwnerF-${tag.slice(0, 4)}`,
    ownerLastName: `OwnerL-${tag.slice(0, 4)}`,
    ownerEmail: `owner-${tag}@${tag}.invalid`,
    ownerPhone: `+2547${randomDigits(8)}`,
    password: buildEphemeralPassword(),
  };
}

export function buildEphemeralStaffPayload(roleId: string, branchIds: string[]) {
  const tag = randomHex(5);
  return {
    firstName: `StaffF-${tag.slice(0, 4)}`,
    lastName: `StaffL-${tag.slice(0, 4)}`,
    email: `staff-${tag}@${tag}.invalid`,
    phone: `+2547${randomDigits(8)}`,
    password: buildEphemeralPassword(),
    roleId,
    branchIds,
  };
}

const TENANT_CHILD_TABLES = [
  "pos_refunds",
  "pos_suspended_carts",
  "class_waitlists",
  "class_categories",
  "access_overrides",
  "access_events",
  "access_devices",
  "access_policies",
  "fitness_assessments",
  "workout_plan_exercises",
  "workout_plans",
  "exercises",
  "trainer_commissions",
  "training_sessions",
  "training_packages",
  "trainer_member_assignments",
  "trainer_availability",
  "class_bookings",
  "fitness_classes",
  "trainers",
  "refunds",
  "payments",
  "sale_items",
  "expenses",
  "inventory_balances",
  "products",
  "attendance_records",
  "membership_cancellations",
  "membership_freezes",
  "membership_renewals",
  "membership_plan_branches",
  "memberships",
  "sales",
  "membership_plans",
  "member_notes",
  "member_documents",
  "member_emergency_contacts",
  "members",
  "audit_logs",
  "login_attempts",
  "user_sessions",
  "user_branch_access",
  "user_roles",
  "role_permissions",
  "roles",
  "users",
  "branch_settings",
  "branches",
  "tenant_subscriptions",
] as const;

export async function cleanupTestTenants(tenantIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(tenantIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const existingRes = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`
  );
  const existingTables = new Set(existingRes.rows.map((r) => r.tablename));

  const idList = sql.join(
    uniqueIds.map((id) => sql`${id}::uuid`),
    sql`, `
  );

  for (const table of TENANT_CHILD_TABLES) {
    if (existingTables.has(table)) {
      await db.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE tenant_id IN (${idList})`);
    }
  }

  if (existingTables.has("tenants")) {
    await db.execute(sql`DELETE FROM tenants WHERE id IN (${idList})`);
  }
}