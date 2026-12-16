import { Router } from "express";
import { posController } from "./pos.controller";
import {
  authenticate,
  requireTenant,
  requireAnyPermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

router.get(
  "/sales",
  requireAnyPermission(["pos.sell", "reports.view"]),
  (req, res, next) => posController.listSales(req, res, next)
);

router.post(
  "/sales",
  requireAnyPermission(["pos.sell"]),
  (req, res, next) => posController.checkout(req, res, next)
);

router.post(
  "/retail-checkout",
  requireAnyPermission(["pos.sell"]),
  (req, res, next) => posController.checkoutRetail(req, res, next)
);

router.get(
  "/suspended-carts",
  requireAnyPermission(["pos.sell"]),
  (req, res, next) => posController.listSuspendedCarts(req, res, next)
);

router.post(
  "/suspended-carts",
  requireAnyPermission(["pos.sell"]),
  (req, res, next) => posController.suspendCart(req, res, next)
);

router.post(
  "/suspended-carts/:cartId/recover",
  requireAnyPermission(["pos.sell"]),
  (req, res, next) => posController.recoverSuspendedCart(req, res, next)
);

router.get(
  "/refunds",
  requireAnyPermission(["pos.refund", "reports.view"]),
  (req, res, next) => posController.listRefunds(req, res, next)
);

router.post(
  "/refunds",
  requireAnyPermission(["pos.refund"]),
  (req, res, next) => posController.createRefund(req, res, next)
);

router.get(
  "/registers",
  requireAnyPermission(["shifts.open", "shifts.close", "pos.sell", "reports.view"]),
  (req, res, next) => posController.listRegisters(req, res, next)
);

router.get(
  "/shifts",
  requireAnyPermission(["shifts.open", "shifts.close", "reports.view"]),
  (req, res, next) => posController.listShifts(req, res, next)
);

router.post(
  "/shifts/open",
  requireAnyPermission(["shifts.open"]),
  (req, res, next) => posController.openShift(req, res, next)
);

router.post(
  "/shifts/:shiftId/close",
  requireAnyPermission(["shifts.close"]),
  (req, res, next) => posController.closeShift(req, res, next)
);

export default router;