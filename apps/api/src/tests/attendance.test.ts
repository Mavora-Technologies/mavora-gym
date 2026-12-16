import crypto from "crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { db, pool } from "../db";
import { memberships } from "../db/schema";
import {
  buildEphemeralOrgPayload,
  buildEphemeralStaffPayload,
  cleanupTestTenants,
} from "./test-helpers";

const app = createApp();

describe("Fitness By Mavora — Phase 5 Attendance, QR Access Control & Occupancy", () => {
  const createdTenantIds: string[] = [];

  let tokenA = "";
  let tokenB = "";
  let branchA1Id = "";
  let branchA2Id = "";
  let memberAId = "";
  let memberAQr = "";
  let activeSubId = "";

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
    tokenA = resA.body.data.accessToken;
    branchA1Id = resA.body.data.primaryBranch.id;
    tokenB = resB.body.data.accessToken;

    const tag = crypto.randomBytes(4).toString("hex");

    // Create a second branch for Tenant A to test UNAUTHORIZED_BRANCH
    const branch2Res = await request(app)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: `Branch2-${tag}`, code: `B2-${tag.slice(0, 4).toUpperCase()}` });
    expect(branch2Res.status).toBe(201);
    branchA2Id = branch2Res.body.data.id;

    // Create branch-restricted 24-hour plan for Branch 1 only
    const planRes = await request(app)
      .post("/api/v1/memberships/plans")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        name: `AccessPlan-${tag}`,
        planType: "monthly",
        durationDays: 30,
        price: 4000,
        freezeAllowanceDays: 10,
        maxFreezeCount: 2,
        allowAllBranches: false,
        permittedBranchIds: [branchA1Id],
        accessStartTime: "00:00",
        accessEndTime: "23:59",
        accessDays: "mon,tue,wed,thu,fri,sat,sun",
        taxRatePercent: 0,
      });
    expect(planRes.status).toBe(201);
    const planId = planRes.body.data.id;

    // Register Member A
    const memRes = await request(app)
      .post("/api/v1/members")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        branchId: branchA1Id,
        firstName: `AccF-${tag}`,
        lastName: `AccL-${tag}`,
        phone: `+2547${crypto.randomInt(10000000, 99999999)}`,
        termsAccepted: true,
        privacyConsent: true,
      });
    expect(memRes.status).toBe(201);
    memberAId = memRes.body.data.id;
    memberAQr = memRes.body.data.qrToken;

    // Assign unpaid subscription first
    const subRes = await request(app)
      .post("/api/v1/memberships/subscriptions")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ memberId: memberAId, planId });
    expect(subRes.status).toBe(201);
    activeSubId = subRes.body.data.subscription.id;
  });

  afterAll(async () => {
    await cleanupTestTenants(createdTenantIds);
    await pool.end();
  });

  it("denies unpaid subscription with OUTSTANDING_PAYMENT_RESTRICTION and rejects cross-tenant QR", async () => {
    const unpaidAttempt = await request(app)
      .post("/api/v1/attendance/check-in")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ qrToken: memberAQr, branchId: branchA1Id });

    expect(unpaidAttempt.status).toBe(200);
    expect(unpaidAttempt.body.data.granted).toBe(false);
    expect(unpaidAttempt.body.data.decision).toBe("OUTSTANDING_PAYMENT_RESTRICTION");

    // Tenant B scanning Tenant A's QR MUST fail as INVALID_QR_CODE
    const crossTenantScan = await request(app)
      .post("/api/v1/attendance/check-in")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ qrToken: memberAQr });

    expect(crossTenantScan.status).toBe(200);
    expect(crossTenantScan.body.data.granted).toBe(false);
    expect(crossTenantScan.body.data.decision).toBe("INVALID_QR_CODE");
  });

  it("grants entry once paid, blocks wrong branch, blocks duplicate scan, and updates live occupancy on checkout", async () => {
    const refTag = crypto.randomBytes(3).toString("hex").toUpperCase();
    const payRes = await request(app)
      .post(`/api/v1/memberships/subscriptions/${activeSubId}/confirm-payment`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ method: "mpesa", amount: 4000, providerReference: `MP-${refTag}` });
    expect(payRes.status).toBe(200);

    // Wrong branch -> UNAUTHORIZED_BRANCH
    const wrongBranch = await request(app)
      .post("/api/v1/attendance/check-in")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ qrToken: memberAQr, branchId: branchA2Id });
    expect(wrongBranch.body.data.decision).toBe("UNAUTHORIZED_BRANCH");

    // Permitted branch -> ACCESS_GRANTED
    const grantRes = await request(app)
      .post("/api/v1/attendance/check-in")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ qrToken: memberAQr, branchId: branchA1Id });
    expect(grantRes.status).toBe(200);
    expect(grantRes.body.data.granted).toBe(true);
    expect(grantRes.body.data.decision).toBe("ACCESS_GRANTED");
    const attendanceId = grantRes.body.data.attendanceRecord.id;

    // Immediate re-scan -> DUPLICATE_ENTRY_ATTEMPT
    const dupRes = await request(app)
      .post("/api/v1/attendance/check-in")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ qrToken: memberAQr, branchId: branchA1Id });
    expect(dupRes.body.data.decision).toBe("DUPLICATE_ENTRY_ATTEMPT");

    // Live occupancy must be 1
    const occBefore = await request(app)
      .get(`/api/v1/attendance/reception-workspace?branchId=${branchA1Id}`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(occBefore.status).toBe(200);
    expect(occBefore.body.data.occupancy.current).toBe(1);

    // Check-out -> occupancy returns to 0
    const outRes = await request(app)
      .post("/api/v1/attendance/check-out")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ attendanceId });
    expect(outRes.status).toBe(200);

    const occAfter = await request(app)
      .get(`/api/v1/attendance/reception-workspace?branchId=${branchA1Id}`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(occAfter.body.data.occupancy.current).toBe(0);
  });

  it("denies frozen and expired subscriptions, and enforces RBAC on manual override", async () => {
    const start = new Date();
    const end = new Date(start.getTime() + 3 * 24 * 60 * 60 * 1000);

    await request(app)
      .post(`/api/v1/memberships/subscriptions/${activeSubId}/freeze`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        freezeStartDate: start.toISOString(),
        freezeEndDate: end.toISOString(),
        reason: "Short freeze check",
      });

    const frozenRes = await request(app)
      .post("/api/v1/attendance/check-in")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ qrToken: memberAQr, branchId: branchA1Id });
    expect(frozenRes.body.data.decision).toBe("MEMBERSHIP_FROZEN");

    await request(app)
      .post(`/api/v1/memberships/subscriptions/${activeSubId}/unfreeze`)
      .set("Authorization", `Bearer ${tokenA}`);

    // Backdate expiry -> MEMBERSHIP_EXPIRED
    await db
      .update(memberships)
      .set({ endDate: new Date(Date.now() - 86400000) })
      .where(eq(memberships.id, activeSubId));

    const expiredRes = await request(app)
      .post("/api/v1/attendance/check-in")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ qrToken: memberAQr, branchId: branchA1Id });
    expect(expiredRes.body.data.decision).toBe("MEMBERSHIP_EXPIRED");

    // Receptionist without attendance.override must receive 403
    const rolesRes = await request(app)
      .get("/api/v1/rbac/roles")
      .set("Authorization", `Bearer ${tokenA}`);
    const receptionistRole = rolesRes.body.data.find((r: { slug: string }) => r.slug === "receptionist");
    const staffPayload = buildEphemeralStaffPayload(receptionistRole.id, [branchA1Id]);

    await request(app)
      .post("/api/v1/rbac/staff")
      .set("Authorization", `Bearer ${tokenA}`)
      .send(staffPayload);

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: staffPayload.email, password: staffPayload.password });
    const receptionistToken = loginRes.body.data.accessToken;

    const blockedOverride = await request(app)
      .post("/api/v1/attendance/override")
      .set("Authorization", `Bearer ${receptionistToken}`)
      .send({
        memberId: memberAId,
        branchId: branchA1Id,
        reason: "Unauthorized receptionist override test",
      });
    expect(blockedOverride.status).toBe(403);

    // Authorized owner override succeeds and writes audit trail
    const allowedOverride = await request(app)
      .post("/api/v1/attendance/override")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        memberId: memberAId,
        branchId: branchA1Id,
        reason: "Manager approved 1-day renewal grace visit",
      });
    expect(allowedOverride.status).toBe(201);
    expect(allowedOverride.body.data.override.reason).toBe(
      "Manager approved 1-day renewal grace visit"
    );
  });
});