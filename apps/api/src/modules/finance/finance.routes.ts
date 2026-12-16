import { Router } from "express";
import { financeController } from "./finance.controller";
import {
  authenticate,
  requireTenant,
  requireAnyPermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

router.get(
  "/summary",
  requireAnyPermission(["reports.view", "settings.manage", "pos.sell"]),
  (req, res, next) => financeController.getSummary(req, res, next)
);

router.get(
  "/expenses",
  requireAnyPermission(["reports.view", "settings.manage"]),
  (req, res, next) => financeController.listExpenses(req, res, next)
);
router.post(
  "/expenses",
  requireAnyPermission(["reports.view", "settings.manage", "pos.sell"]),
  (req, res, next) => financeController.createExpense(req, res, next)
);
router.patch(
  "/expenses/:expenseId/status",
  requireAnyPermission(["settings.manage", "refunds.approve"]),
  (req, res, next) => financeController.updateExpenseStatus(req, res, next)
);

router.get(
  "/registers",
  requireAnyPermission(["pos.sell", "reports.view", "settings.manage"]),
  (req, res, next) => financeController.listRegisters(req, res, next)
);
router.post(
  "/registers",
  requireAnyPermission(["settings.manage", "branches.manage"]),
  (req, res, next) => financeController.createRegister(req, res, next)
);

router.get(
  "/shifts",
  requireAnyPermission(["pos.sell", "reports.view", "settings.manage"]),
  (req, res, next) => financeController.listShifts(req, res, next)
);
router.post(
  "/shifts/open",
  requireAnyPermission(["pos.sell", "settings.manage"]),
  (req, res, next) => financeController.openShift(req, res, next)
);
router.post(
  "/shifts/:shiftId/movements",
  requireAnyPermission(["pos.sell", "settings.manage"]),
  (req, res, next) => financeController.recordMovement(req, res, next)
);
router.post(
  "/shifts/:shiftId/close",
  requireAnyPermission(["pos.sell", "settings.manage"]),
  (req, res, next) => financeController.closeShift(req, res, next)
);

export default router;