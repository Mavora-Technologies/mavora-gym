import { Router } from "express";
import { reportsController } from "./reports.controller";
import {
  authenticate,
  requireTenant,
  requireAnyPermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

router.get(
  "/",
  requireAnyPermission(["reports.view", "settings.manage"]),
  (req, res, next) => reportsController.getReport(req, res, next)
);

export default router;