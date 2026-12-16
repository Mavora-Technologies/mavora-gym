import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { pool } from "../db";
import {
  buildEphemeralOrgPayload,
  buildEphemeralStaffPayload,
  cleanupTestTenants,
} from "./test-helpers";

const app = createApp();

describe("Fitness By Mavora — Multi-Tenant Isolation & RBAC Verification", () => {
  const createdTenantIds: string[] = [];

  let tenantAToken = "";
  let tenantABranchId = "";
  let tenantBBranchId = "";

  beforeAll(async () => {
    const [resA, resB] = await Promise.all([
      request(app)
        .post("/api/v1/auth/register-organization")
        .send(buildEphemeralOrgPayload()),
      request(app)
        .post("/api/v1/auth/register-organization")
        .send(buildEphemeralOrgPayload()),
    ]);

    expect(resA.status).toBe(201);
    expect(resB.status).toBe(201);

    createdTenantIds.push(resA.body.data.tenant.id, resB.body.data.tenant.id);
    tenantAToken = resA.body.data.accessToken;
    tenantABranchId = resA.body.data.primaryBranch.id;
    tenantBBranchId = resB.body.data.primaryBranch.id;
  });

  afterAll(async () => {
    await cleanupTestTenants(createdTenantIds);
    await pool.end();
  });

  it("isolates branch lists between two tenants", async () => {
    const resA = await request(app)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${tenantAToken}`);

    expect(resA.status).toBe(200);
    const idsA = resA.body.data.map((b: { id: string }) => b.id);
    expect(idsA).toContain(tenantABranchId);
    expect(idsA).not.toContain(tenantBBranchId);
  });

  it("blocks cross-tenant branch read and modification by ID", async () => {
    const getRes = await request(app)
      .get(`/api/v1/branches/${tenantBBranchId}`)
      .set("Authorization", `Bearer ${tenantAToken}`);
    expect(getRes.status).toBe(404);

    const patchRes = await request(app)
      .patch(`/api/v1/branches/${tenantBBranchId}`)
      .set("Authorization", `Bearer ${tenantAToken}`)
      .send({ name: `Mutated-${Date.now()}` });
    expect(patchRes.status).toBe(404);
  });

  it("rejects cross-tenant branch assignment during staff provisioning", async () => {
    const rolesRes = await request(app)
      .get("/api/v1/rbac/roles")
      .set("Authorization", `Bearer ${tenantAToken}`);
    const receptionistRole = rolesRes.body.data.find(
      (r: { slug: string }) => r.slug === "receptionist"
    );

    const crossTenantStaff = await request(app)
      .post("/api/v1/rbac/staff")
      .set("Authorization", `Bearer ${tenantAToken}`)
      .send(buildEphemeralStaffPayload(receptionistRole.id, [tenantBBranchId]));

    expect(crossTenantStaff.status).toBe(400);
  });

  it("enforces granular RBAC so a Receptionist cannot create branches or view audit logs", async () => {
    const rolesRes = await request(app)
      .get("/api/v1/rbac/roles")
      .set("Authorization", `Bearer ${tenantAToken}`);
    const receptionistRole = rolesRes.body.data.find(
      (r: { slug: string }) => r.slug === "receptionist"
    );

    const staffPayload = buildEphemeralStaffPayload(receptionistRole.id, [tenantABranchId]);
    const staffRes = await request(app)
      .post("/api/v1/rbac/staff")
      .set("Authorization", `Bearer ${tenantAToken}`)
      .send(staffPayload);
    expect(staffRes.status).toBe(201);

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: staffPayload.email,
        password: staffPayload.password,
      });
    expect(loginRes.status).toBe(200);
    const receptionistToken = loginRes.body.data.accessToken;

    const createBranchAttempt = await request(app)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${receptionistToken}`)
      .send({ name: `Blocked-${Date.now()}`, code: `BLK-${Date.now().toString().slice(-4)}` });
    expect(createBranchAttempt.status).toBe(403);

    const auditAttempt = await request(app)
      .get("/api/v1/audit-logs")
      .set("Authorization", `Bearer ${receptionistToken}`);
    expect(auditAttempt.status).toBe(403);
  });

  it("persists real audit logs scoped strictly to the tenant", async () => {
    const auditA = await request(app)
      .get("/api/v1/audit-logs")
      .set("Authorization", `Bearer ${tenantAToken}`);

    expect(auditA.status).toBe(200);
    expect(auditA.body.data.length).toBeGreaterThan(0);
    const actions = auditA.body.data.map((l: { action: string }) => l.action);
    expect(actions).toContain("tenant.registered");
    expect(actions).toContain("staff.created");
  });
});