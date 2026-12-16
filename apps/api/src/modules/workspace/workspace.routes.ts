// apps/api/src/modules/workspace/workspace.routes.ts
import { Router } from "express";
import { authenticate, requireTenant } from "../../middleware/auth.middleware";
import { workspaceController } from "./workspace.controller";

const router = Router();
router.use(authenticate, requireTenant);

router.get("/tenants/current", (req, res, next) =>
  workspaceController.getCurrentTenant(req, res, next)
);
router.patch("/tenants/current", (req, res, next) =>
  workspaceController.updateCurrentTenant(req, res, next)
);
router.patch("/tenants/settings", (req, res, next) =>
  workspaceController.updateCurrentTenant(req, res, next)
);
router.post("/notifications/acknowledge", (req, res, next) =>
  workspaceController.acknowledgeNotifications(req, res, next)
);

export default router;