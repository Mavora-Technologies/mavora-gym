import crypto from "crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { db, pool } from "../db";
import { members, sales, payments, attendanceRecords } from "../db/schema";
import { buildEphemeralOrgPayload, cleanupTestTenants } from "./test-helpers";

const app = createApp();

describe("Fitness By Mavora — Phase 2 Dashboard BI & Date/Branch Isolation", () => {
  const createdTenantIds: string[] = [];

  let tokenA = "";
  let tokenB = "";
  let branchBId = "";
  let expectedPaymentMajor = 0;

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

    const tenantAId = resA.body.data.tenant.id;
    const branchAId = resA.body.data.primaryBranch.id;
    const tenantBId = resB.body.data.tenant.id;

    createdTenantIds.push(tenantAId, tenantBId);
    tokenA = resA.body.data.accessToken;
    tokenB = resB.body.data.accessToken;
    branchBId = resB.body.data.primaryBranch.id;

    const tag = crypto.randomBytes(4).toString("hex");
    const subtotalCents = crypto.randomInt(1000, 9000) * 100;
    const taxCents = Math.round(subtotalCents * 0.16);
    const totalCents = subtotalCents + taxCents;
    expectedPaymentMajor = totalCents / 100;

    const [member] = await db
      .insert(members)
      .values({
        tenantId: tenantAId,
        branchId: branchAId,
        memberNumber: `M-${tag}`,
        qrToken: crypto.randomBytes(24).toString("hex"),
        firstName: `MFirst-${tag}`,
        lastName: `MLast-${tag}`,
        phone: `+2547${crypto.randomInt(10000000, 99999999)}`,
        status: "active",
      })
      .returning();

    const [sale] = await db
      .insert(sales)
      .values({
        tenantId: tenantAId,
        branchId: branchAId,
        memberId: member.id,
        receiptNumber: `RCP-${tag}`,
        revenueCategory: "membership",
        subtotalCents,
        taxCents,
        totalCents,
        paidCents: totalCents,
        balanceDueCents: 0,
        status: "paid",
      })
      .returning();

    await db.insert(payments).values({
      tenantId: tenantAId,
      branchId: branchAId,
      saleId: sale.id,
      memberId: member.id,
      method: "mpesa",
      amountCents: totalCents,
      providerReference: `TX-${tag.toUpperCase()}`,
      status: "confirmed",
      confirmedAt: new Date(),
    });

    await db.insert(attendanceRecords).values({
      tenantId: tenantAId,
      branchId: branchAId,
      memberId: member.id,
      checkInMethod: "qr",
    });
  });

  afterAll(async () => {
    await cleanupTestTenants(createdTenantIds);
    await pool.end();
  });

  it("computes live DB KPIs for Tenant A with zero leakage to Tenant B", async () => {
    const dashA = await request(app)
      .get("/api/v1/dashboard/overview?preset=today")
      .set("Authorization", `Bearer ${tokenA}`);

    expect(dashA.status).toBe(200);
    expect(dashA.body.data.kpis.activeMembers.value).toBe(1);
    expect(dashA.body.data.kpis.todayAttendance.value).toBe(1);
    expect(dashA.body.data.kpis.todayRevenue.value).toBe(expectedPaymentMajor);

    const dashB = await request(app)
      .get("/api/v1/dashboard/overview?preset=today")
      .set("Authorization", `Bearer ${tokenB}`);

    expect(dashB.status).toBe(200);
    expect(dashB.body.data.kpis.activeMembers.value).toBe(0);
    expect(dashB.body.data.kpis.todayRevenue.value).toBe(0);
  });

  it("respects date filter boundaries", async () => {
    const yesterdayDash = await request(app)
      .get("/api/v1/dashboard/overview?preset=yesterday")
      .set("Authorization", `Bearer ${tokenA}`);

    expect(yesterdayDash.status).toBe(200);
    expect(yesterdayDash.body.data.kpis.periodRevenue.value).toBe(0);
    expect(yesterdayDash.body.data.kpis.periodAttendance.value).toBe(0);
  });

  it("blocks cross-tenant branchId filtering", async () => {
    const crossBranch = await request(app)
      .get(`/api/v1/dashboard/overview?preset=today&branchId=${branchBId}`)
      .set("Authorization", `Bearer ${tokenA}`);

    expect(crossBranch.status).toBe(403);
  });
});