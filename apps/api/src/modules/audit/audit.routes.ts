import { Router } from "express";
import { auditController } from "./audit.controller";
import {
  authenticate,
  requireTenant,
  requirePermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

router.get("/", requirePermission("audit_logs.view"), (req, res, next) =>
  auditController.list(req, res, next)
);

export default router;