import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { sql } from "drizzle-orm";
import { env } from "./config/env";
import { db } from "./db";
import authRoutes from "./modules/auth/auth.routes";
import branchesRoutes from "./modules/branches/branches.routes";
import rbacRoutes from "./modules/rbac/rbac.routes";
import auditRoutes from "./modules/audit/audit.routes";
import dashboardRoutes from "./modules/dashboard/dashboard.routes";
import membersRoutes from "./modules/members/members.routes";
import membershipsRoutes from "./modules/memberships/memberships.routes";
import attendanceRoutes from "./modules/attendance/attendance.routes";
import fitnessRoutes from "./modules/fitness/fitness.routes";
import classesRoutes from "./modules/classes/classes.routes";
import posRoutes from "./modules/pos/pos.routes";
import { errorHandler } from "./middleware/errorHandler";
import inventoryRoutes from "./modules/inventory/inventory.routes";
import financeRoutes from "./modules/finance/finance.routes";
import facilitiesRoutes from "./modules/facilities/facilities.routes";
import crmRoutes from "./modules/crm/crm.routes";
import reportsRoutes from "./modules/reports/reports.routes";
import aiCopilotRoutes from "./modules/ai-copilot/ai-copilot.routes";
import integrationsRoutes from "./modules/integrations/integrations.routes";
import memberPortalRoutes from "./modules/member-portal/member-portal.routes";
import receptionRoutes from "./modules/reception/reception.routes";
import procurementRoutes from "./modules/procurement/procurement.routes";
import workspaceRoutes from "./modules/workspace/workspace.routes";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((o) => o.trim()),
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "X-Branch-Id",
        "Idempotency-Key",
        "idempotency-key",
      ],
    })
  );

  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: env.NODE_ENV === "test" ? 1000 : 300,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  app.use(express.json({ limit: "2mb" }));

  app.get("/api/v1/health", async (_req, res, next) => {
    try {
      await db.execute(sql`SELECT 1`);
      res.status(200).json({
        success: true,
        service: "Fitness By Mavora API",
        database: "connected",
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.use("/api/v1/auth", authRoutes);
  app.use("/api/v1/branches", branchesRoutes);
  app.use("/api/v1/rbac", rbacRoutes);
  app.use("/api/v1/audit-logs", auditRoutes);
  app.use("/api/v1/dashboard", dashboardRoutes);
  app.use("/api/v1/members", membersRoutes);
  app.use("/api/v1/memberships", membershipsRoutes);
  app.use("/api/v1/attendance", attendanceRoutes);
  app.use("/api/v1/fitness", fitnessRoutes);
  app.use("/api/v1/classes", classesRoutes);
  app.use("/api/v1/pos", posRoutes);
  app.use("/api/v1/inventory", inventoryRoutes);
  app.use("/api/v1/finance", financeRoutes);
  app.use("/api/v1/facilities", facilitiesRoutes);
  app.use("/api/v1/crm", crmRoutes);
  app.use("/api/v1/reports", reportsRoutes);
  app.use("/api/v1/ai-copilot", aiCopilotRoutes);
  app.use("/api/v1/integrations", integrationsRoutes);
  app.use("/api/v1/member-portal", memberPortalRoutes);
  app.use("/api/v1/reception", receptionRoutes);
  app.use("/api/v1/procurement", procurementRoutes);
  app.use("/api/v1/workspace", workspaceRoutes);

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Endpoint not found" },
    });
  });

  app.use(errorHandler);
  return app;
}