import crypto from "crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { pool } from "../db";
import { buildEphemeralOrgPayload, cleanupTestTenants } from "./test-helpers";

const app = createApp();

describe("Fitness By Mavora — Phase 7 Classes, Capacity Enforcement & Waiting Lists", () => {
  const createdTenantIds: string[] = [];

  let tokenA = "";
  let tokenB = "";
  let branchAId = "";
  let classId = "";
  let m1Id = "";
  let m2Id = "";
  let m3Id = "";
  let b1Id = "";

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
    const planRes = await request(app)
      .post("/api/v1/memberships/plans")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        name: `ClassPlan-${tag}`,
        planType: "monthly",
        durationDays: 30,
        price: 3000,
        taxRatePercent: 0,
      });
    const planId = planRes.body.data.id;

    // Create 3 active paid members for capacity & waitlist testing
    const createActiveMember = async (suffix: string) => {
      const mem = await request(app)
        .post("/api/v1/members")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({
          branchId: branchAId,
          firstName: `Cls${suffix}-${tag}`,
          lastName: `Mem-${tag}`,
          phone: `+2547${crypto.randomInt(10000000, 99999999)}`,
          termsAccepted: true,
          privacyConsent: true,
        });
      const id = mem.body.data.id;
      const sub = await request(app)
        .post("/api/v1/memberships/subscriptions")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({
          memberId: id,
          planId,
          payment: {
            method: "cash",
            amount: 3000,
            providerReference: `REF-${suffix}-${tag}`,
            confirmImmediately: true,
          },
        });
      expect(sub.status).toBe(201);
      return id;
    };

    m1Id = await createActiveMember("1");
    m2Id = await createActiveMember("2");
    m3Id = await createActiveMember("3");
  });

  afterAll(async () => {
    await cleanupTestTenants(createdTenantIds);
    await pool.end();
  });

  it("enforces max class capacity, places overflow on waiting list, and auto-promotes on cancellation", async () => {
    const tag = crypto.randomBytes(3).toString("hex");
    const start = new Date(Date.now() + 7200_000);
    const end = new Date(start.getTime() + 3600_000);

    // Create class with capacity = 2
    const clsRes = await request(app)
      .post("/api/v1/classes")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        branchId: branchAId,
        name: `Spin-${tag}`,
        category: "Spin",
        room: `Studio-${tag}`,
        scheduledStart: start.toISOString(),
        scheduledEnd: end.toISOString(),
        maxCapacity: 2,
      });

    expect(clsRes.status).toBe(201);
    classId = clsRes.body.data[0].id;

    // 1st member -> booked
    const r1 = await request(app)
      .post(`/api/v1/classes/${classId}/bookings`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ memberId: m1Id });
    expect(r1.body.data.mode).toBe("booked");
    b1Id = r1.body.data.booking.id;

    // Duplicate booking -> 409
    const dup = await request(app)
      .post(`/api/v1/classes/${classId}/bookings`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ memberId: m1Id });
    expect(dup.status).toBe(409);

    // 2nd member -> booked (class now full at 2/2)
    const r2 = await request(app)
      .post(`/api/v1/classes/${classId}/bookings`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ memberId: m2Id });
    expect(r2.body.data.mode).toBe("booked");

    // 3rd member -> placed on waiting list at position 1
    const r3 = await request(app)
      .post(`/api/v1/classes/${classId}/bookings`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ memberId: m3Id });
    expect(r3.body.data.mode).toBe("waitlisted");
    expect(r3.body.data.waitlistEntry.position).toBe(1);

    // Cancel 1st member's booking -> m3 MUST be auto-promoted to confirmed booking
    const cancelRes = await request(app)
      .patch(`/api/v1/classes/bookings/${b1Id}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ status: "cancelled" });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.promotedBooking).not.toBeNull();
    expect(cancelRes.body.data.promotedBooking.memberId).toBe(m3Id);
    expect(cancelRes.body.data.promotedBooking.status).toBe("confirmed");

    // Cross-tenant isolation check
    const crossList = await request(app)
      .get("/api/v1/classes")
      .set("Authorization", `Bearer ${tokenB}`);
    expect(crossList.body.data.length).toBe(0);
  });
});