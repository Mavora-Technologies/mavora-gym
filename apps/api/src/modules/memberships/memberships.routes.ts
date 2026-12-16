import { Router } from "express";
import { membershipsController } from "./memberships.controller";
import {
  authenticate,
  requireTenant,
  requirePermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

// Plans
router.get("/plans", requirePermission("members.view"), (req, res, next) =>
  membershipsController.listPlans(req, res, next)
);
router.post("/plans", requirePermission("settings.manage"), (req, res, next) =>
  membershipsController.createPlan(req, res, next)
);
router.patch("/plans/:planId", requirePermission("settings.manage"), (req, res, next) =>
  membershipsController.updatePlan(req, res, next)
);

// Subscriptions
router.get("/subscriptions", requirePermission("members.view"), (req, res, next) =>
  membershipsController.listSubscriptions(req, res, next)
);
router.post("/subscriptions", requirePermission("memberships.create"), (req, res, next) =>
  membershipsController.createSubscription(req, res, next)
);
router.post(
  "/subscriptions/:membershipId/confirm-payment",
  requirePermission("pos.sell"),
  (req, res, next) => membershipsController.confirmPayment(req, res, next)
);
router.post(
  "/subscriptions/:membershipId/renew",
  requirePermission("memberships.renew"),
  (req, res, next) => membershipsController.renewSubscription(req, res, next)
);
router.post(
  "/subscriptions/:membershipId/freeze",
  requirePermission("memberships.freeze"),
  (req, res, next) => membershipsController.freezeSubscription(req, res, next)
);
router.post(
  "/subscriptions/:membershipId/unfreeze",
  requirePermission("memberships.freeze"),
  (req, res, next) => membershipsController.unfreezeSubscription(req, res, next)
);
router.post(
  "/subscriptions/:membershipId/cancel",
  requirePermission("memberships.cancel"),
  (req, res, next) => membershipsController.cancelSubscription(req, res, next)
);
router.post(
  "/subscriptions/run-expiry-sweep",
  requirePermission("memberships.renew"),
  (req, res, next) => membershipsController.runExpirySweep(req, res, next)
);

export default router;