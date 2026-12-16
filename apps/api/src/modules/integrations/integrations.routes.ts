// integrations.routes.ts
import { Router } from "express";
import { authenticate, requirePermission } from "../../middleware/auth.middleware";
import { integrationsController } from "./integrations.controller";

const router = Router();

// Verified M-Pesa/Daraja callback endpoint (tenantId validated & reconciled against persisted payment records)
router.post("/callbacks/daraja", (req, res, next) =>
  integrationsController.darajaCallback(req, res, next)
);

router.use(authenticate);

router.get("/configs", requirePermission("settings.manage"), (req, res, next) =>
  integrationsController.listConfigs(req, res, next)
);

router.put("/configs", requirePermission("settings.manage"), (req, res, next) =>
  integrationsController.upsertConfig(req, res, next)
);

router.get("/callbacks/daraja", requirePermission("payments.reconcile"), (req, res, next) =>
  integrationsController.listCallbackLogs(req, res, next)
);

router.get("/notifications", requirePermission("dashboard.view"), (req, res, next) =>
  integrationsController.listNotifications(req, res, next)
);

router.post("/notifications/dispatch", requirePermission("dashboard.view"), (req, res, next) =>
  integrationsController.dispatchNotification(req, res, next)
);

router.post("/notifications/sweep", requirePermission("settings.manage"), (req, res, next) =>
  integrationsController.runSweep(req, res, next)
);

export default router;