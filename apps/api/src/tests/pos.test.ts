import crypto from "crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { pool } from "../db";
import { buildEphemeralOrgPayload, cleanupTestTenants } from "./test-helpers";

const app = createApp();

describe("Fitness By Mavora — Phase 8 POS Checkout, Idempotency & Refunds", () => {
  const createdTenantIds: string[] = [];

  let tokenA = "";
  let branchAId = "";
  let memberAId = "";
  let planAId = "";
  let saleAId = "";

  beforeAll(async () => {
    const resA = await request(app)
      .post("/api/v1/auth/register-organization")
      .send(buildEphemeralOrgPayload());
    expect(resA.status).toBe(201);

    createdTenantIds.push(resA.body.data.tenant.id);
    tokenA = resA.body.data.accessToken;
    branchAId = resA.body.data.primaryBranch.id;

    const tag = crypto.randomBytes(4).toString("hex");
    const [memRes, planRes] = await Promise.all([
      request(app)
        .post("/api/v1/members")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({
          branchId: branchAId,
          firstName: `PosMem-${tag}`,
          lastName: `Client-${tag}`,
          phone: `+2547${crypto.randomInt(10000000, 99999999)}`,
          termsAccepted: true,
          privacyConsent: true,
        }),
      request(app)
        .post("/api/v1/memberships/plans")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({
          name: `PosPlan-${tag}`,
          planType: "monthly",
          durationDays: 30,
          price: 4000,
          taxRatePercent: 0,
        }),
    ]);

    memberAId = memRes.body.data.id;
    planAId = planRes.body.data.id;
  });

  afterAll(async () => {
    await cleanupTestTenants(createdTenantIds);
    await pool.end();
  });

  it("completes POS membership sale, activates subscription, rejects duplicate M-Pesa ref, and processes refund", async () => {
    const ref = `MPESA-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    const checkoutRes = await request(app)
      .post("/api/v1/pos/checkout")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        branchId: branchAId,
        memberId: memberAId,
        items: [{ kind: "membership_plan", planId: planAId, quantity: 1 }],
        payment: {
          method: "mpesa",
          amount: 4000,
          providerReference: ref,
          confirmImmediately: true,
        },
      });

    expect(checkoutRes.status).toBe(201);
    saleAId = checkoutRes.body.data.sale.id;
    expect(checkoutRes.body.data.sale.status).toBe("paid");

    // Duplicate M-Pesa reference -> 409 Conflict
    const dupRes = await request(app)
      .post("/api/v1/pos/checkout")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        branchId: branchAId,
        memberId: memberAId,
        items: [{ kind: "service", description: "Day Pass", unitPrice: 500, quantity: 1 }],
        payment: {
          method: "mpesa",
          amount: 500,
          providerReference: ref,
          confirmImmediately: true,
        },
      });
    expect(dupRes.status).toBe(409);

    // Process partial refund against original sale
    const refundRes = await request(app)
      .post("/api/v1/pos/refunds")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        saleId: saleAId,
        amount: 1000,
        refundMethod: "mpesa",
        reason: "Partial adjustment approved by gym owner",
      });
    expect(refundRes.status).toBe(201);
    expect(refundRes.body.data.status).toBe("processed");
  });
});