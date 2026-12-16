import crypto from "crypto";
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

describe("Fitness By Mavora — Phase 3 Member Management & Multi-Tenant Isolation", () => {
  const createdTenantIds: string[] = [];

  let ownerAToken = "";
  let branchAId = "";
  let ownerBToken = "";
  let memberAId = "";
  let memberAQrToken = "";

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
    ownerAToken = resA.body.data.accessToken;
    branchAId = resA.body.data.primaryBranch.id;
    ownerBToken = resB.body.data.accessToken;
  });

  afterAll(async () => {
    await cleanupTestTenants(createdTenantIds);
    await pool.end();
  });

  it("registers a member with auto-generated ID, non-guessable QR token, emergency contact, and audit log", async () => {
    const tag = crypto.randomBytes(4).toString("hex");
    const res = await request(app)
      .post("/api/v1/members")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchAId,
        firstName: `MemF-${tag}`,
        lastName: `MemL-${tag}`,
        phone: `+2547${crypto.randomInt(10000000, 99999999)}`,
        email: `member-${tag}@${tag}.invalid`,
        agreementSigned: true,
        termsAccepted: true,
        privacyConsent: true,
        emergencyContact: {
          fullName: `Kin-${tag}`,
          relationship: "Sibling",
          phone: `+2547${crypto.randomInt(10000000, 99999999)}`,
        },
      });

    expect(res.status).toBe(201);
    expect(res.body.data.memberNumber).toMatch(/^FBM-\d{4}-\d{5}-/);
    expect(res.body.data.qrToken).toMatch(/^fbm_[a-f0-9]{48}$/);
    expect(res.body.data.status).toBe("pending");

    memberAId = res.body.data.id;
    memberAQrToken = res.body.data.qrToken;
  });

  it("supports searching by QR token and loads the full member profile with emergency contacts", async () => {
    const searchRes = await request(app)
      .get(`/api/v1/members?search=${encodeURIComponent(memberAQrToken)}`)
      .set("Authorization", `Bearer ${ownerAToken}`);

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.length).toBe(1);
    expect(searchRes.body.data[0].id).toBe(memberAId);

    const profileRes = await request(app)
      .get(`/api/v1/members/${memberAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`);

    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.emergencyContacts.length).toBe(1);
    expect(profileRes.body.data.auditHistory.length).toBeGreaterThan(0);
  });

  it("blocks Tenant B from viewing or modifying Tenant A's member by ID", async () => {
    const readRes = await request(app)
      .get(`/api/v1/members/${memberAId}`)
      .set("Authorization", `Bearer ${ownerBToken}`);
    expect(readRes.status).toBe(404);

    const patchRes = await request(app)
      .patch(`/api/v1/members/${memberAId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ firstName: "Unauthorized" });
    expect(patchRes.status).toBe(404);
  });

  it("enforces RBAC: Cashier can view members but cannot archive them; Owner can archive while preserving history", async () => {
    const rolesRes = await request(app)
      .get("/api/v1/rbac/roles")
      .set("Authorization", `Bearer ${ownerAToken}`);
    const cashierRole = rolesRes.body.data.find((r: { slug: string }) => r.slug === "cashier");

    const staffPayload = buildEphemeralStaffPayload(cashierRole.id, [branchAId]);
    const createStaff = await request(app)
      .post("/api/v1/rbac/staff")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send(staffPayload);
    expect(createStaff.status).toBe(201);

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: staffPayload.email, password: staffPayload.password });
    const cashierToken = loginRes.body.data.accessToken;

    const cashierArchive = await request(app)
      .patch(`/api/v1/members/${memberAId}/status`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ status: "archived", reason: "Unauthorized attempt" });
    expect(cashierArchive.status).toBe(403);

    const ownerArchive = await request(app)
      .patch(`/api/v1/members/${memberAId}/status`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ status: "archived", reason: "Member relocated" });
    expect(ownerArchive.status).toBe(200);
    expect(ownerArchive.body.data.status).toBe("archived");

    // Still persisted when explicitly filtered by archived status
    const archivedList = await request(app)
      .get("/api/v1/members?status=archived")
      .set("Authorization", `Bearer ${ownerAToken}`);
    expect(archivedList.body.data.some((m: { id: string }) => m.id === memberAId)).toBe(true);
  });
});