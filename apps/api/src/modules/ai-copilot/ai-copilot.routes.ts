// ai-copilot.routes.ts
import { Router } from "express";
import { authenticate, requirePermission } from "../../middleware/auth.middleware";
import { aiCopilotController } from "./ai-copilot.controller";

const router = Router();
router.use(authenticate);

router.get("/history", requirePermission("dashboard.view"), (req, res, next) =>
  aiCopilotController.history(req, res, next)
);

router.post("/query", requirePermission("dashboard.view"), (req, res, next) =>
  aiCopilotController.query(req, res, next)
);

export default router;