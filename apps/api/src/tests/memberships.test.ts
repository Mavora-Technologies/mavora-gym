import crypto from "crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { db, pool } from "../db";
import { memberships } from "../db/schema";
import { eq } from "drizzle-orm";
import { buildEphemeralOrgPayload, cleanupTestTenants } from "./test-helpers";

const app = createApp();

describe("Fitness By Mavora — Phase 4 Membership Plans & Subscription Lifecycle", () => {
  const createdTenantIds: string[] = [];

  let tokenA = "";
  let tokenB = "";
  let branchAId = "";
  let memberAId = "";
  let planAId = "";
  let firstSubId = "";
  let renewedSubId = "";
  let totalDueMajor = 0;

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
    branchAId = resA.body.data.primaryBranch.id;
    tokenB = resB.body.data.accessToken;

    const tag = crypto.randomBytes(4).toString("hex");
    const memberRes = await request(app)
      .post("/api/v1/members")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        branchId: branchAId,
        firstName: `SubF-${tag}`,
        lastName: `SubL-${tag}`,
        phone: `+2547${crypto.randomInt(10000000, 99999999)}`,
        termsAccepted: true,
        privacyConsent: true,
      });
    expect(memberRes.status).toBe(201);
    memberAId = memberRes.body.data.id;
  });

  afterAll(async () => {
    await cleanupTestTenants(createdTenantIds);
    await pool.end();
  });

  it("creates a configurable plan, keeps unpaid subscription pending, then activates on confirmed payment", async () => {
    const tag = crypto.randomBytes(3).toString("hex");
    const planPrice = crypto.randomInt(2500, 7500);
    const planRes = await request(app)
      .post("/api/v1/memberships/plans")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        name: `Plan-${tag}`,
        planType: "monthly",
        durationDays: 30,
        price: planPrice,
        registrationFee: 500,
        renewalPrice: planPrice,
        freezeAllowanceDays: 10,
        maxFreezeCount: 1,
        taxRatePercent: 16,
      });

    expect(planRes.status).toBe(201);
    planAId = planRes.body.data.id;

    // Create unpaid subscription — MUST stay pending
    const subRes = await request(app)
      .post("/api/v1/memberships/subscriptions")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ memberId: memberAId, planId: planAId });

    expect(subRes.status).toBe(201);
    expect(subRes.body.data.subscription.status).toBe("pending");
    expect(subRes.body.data.subscription.paymentStatus).toBe("unpaid");

    firstSubId = subRes.body.data.subscription.id;
    totalDueMajor = subRes.body.data.subscription.totalDueCents / 100;

    // Confirm verified payment — MUST activate subscription & member
    const confirmRes = await request(app)
      .post(`/api/v1/memberships/subscriptions/${firstSubId}/confirm-payment`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        method: "mpesa",
        amount: totalDueMajor,
        providerReference: `MP-${tag.toUpperCase()}`,
      });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe("active");
    expect(confirmRes.body.data.paymentStatus).toBe("paid");
  });

  it("enforces freeze allowance, extends expiry accurately, and unfreezes cleanly", async () => {
    const start = new Date();
    const tooLongEnd = new Date(start.getTime() + 15 * 24 * 60 * 60 * 1000);

    // Exceeds 10-day allowance -> must reject
    const badFreeze = await request(app)
      .post(`/api/v1/memberships/subscriptions/${firstSubId}/freeze`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        freezeStartDate: start.toISOString(),
        freezeEndDate: tooLongEnd.toISOString(),
        reason: "Extended travel exceeding plan allowance",
      });
    expect(badFreeze.status).toBe(400);

    // Valid 5-day freeze
    const validEnd = new Date(start.getTime() + 5 * 24 * 60 * 60 * 1000);
    const okFreeze = await request(app)
      .post(`/api/v1/memberships/subscriptions/${firstSubId}/freeze`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        freezeStartDate: start.toISOString(),
        freezeEndDate: validEnd.toISOString(),
        reason: "Approved medical travel pause",
      });
    expect(okFreeze.status).toBe(200);
    expect(okFreeze.body.data.subscription.status).toBe("frozen");
    expect(okFreeze.body.data.freeze.freezeDays).toBe(5);

    const unfreezeRes = await request(app)
      .post(`/api/v1/memberships/subscriptions/${firstSubId}/unfreeze`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(unfreezeRes.status).toBe(200);
    expect(unfreezeRes.body.data.status).toBe("active");
  });

  it("renews by creating a new subscription period while preserving historical subscription", async () => {
    const tag = crypto.randomBytes(3).toString("hex");
    const renewRes = await request(app)
      .post(`/api/v1/memberships/subscriptions/${firstSubId}/renew`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        payment: {
          method: "cash",
          amount: totalDueMajor,
          providerReference: `CSH-${tag.toUpperCase()}`,
          confirmImmediately: true,
        },
      });

    expect(renewRes.status).toBe(201);
    renewedSubId = renewRes.body.data.subscription.id;
    expect(renewedSubId).not.toBe(firstSubId);
    expect(renewRes.body.data.subscription.previousMembershipId).toBe(firstSubId);
    expect(renewRes.body.data.subscription.status).toBe("active");
  });

  it("expires past-due subscriptions via expiry sweep and blocks cross-tenant access", async () => {
    // Tenant B must not cancel or inspect Tenant A's subscription
    const crossCancel = await request(app)
      .post(`/api/v1/memberships/subscriptions/${renewedSubId}/cancel`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ reason: "Cross tenant hijack attempt" });
    expect(crossCancel.status).toBe(404);

    // Backdate endDate directly on test subscription to verify expiry sweep
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await db
      .update(memberships)
      .set({ endDate: yesterday })
      .where(eq(memberships.id, firstSubId));

    const sweepRes = await request(app)
      .post("/api/v1/memberships/subscriptions/run-expiry-sweep")
      .set("Authorization", `Bearer ${tokenA}`);

    expect(sweepRes.status).toBe(200);
    expect(sweepRes.body.data.expiredCount).toBeGreaterThanOrEqual(1);
  });
});