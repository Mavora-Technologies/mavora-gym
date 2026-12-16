import { Router } from "express";
import { classesController } from "./classes.controller";
import {
  authenticate,
  requireTenant,
  requireAnyPermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

// Categories
router.get(
  "/categories",
  requireAnyPermission(["bookings.manage", "classes.manage", "members.view"]),
  (req, res, next) => classesController.listCategories(req, res, next)
);
router.post(
  "/categories",
  requireAnyPermission(["classes.manage", "settings.manage"]),
  (req, res, next) => classesController.createCategory(req, res, next)
);

// Classes & Recurring Schedules
router.get(
  "/",
  requireAnyPermission(["bookings.manage", "classes.manage", "members.view"]),
  (req, res, next) => classesController.listClasses(req, res, next)
);
router.post(
  "/",
  requireAnyPermission(["classes.manage", "bookings.manage"]),
  (req, res, next) => classesController.createClass(req, res, next)
);
router.patch(
  "/:classId",
  requireAnyPermission(["classes.manage", "bookings.manage"]),
  (req, res, next) => classesController.updateClass(req, res, next)
);

// Roster, Bookings, Capacity Enforcement & Auto-Waitlist
router.get(
  "/:classId/roster",
  requireAnyPermission(["bookings.manage", "classes.manage", "members.view"]),
  (req, res, next) => classesController.getRoster(req, res, next)
);
router.post(
  "/:classId/bookings",
  requireAnyPermission(["bookings.manage", "classes.manage"]),
  (req, res, next) => classesController.bookMember(req, res, next)
);
router.patch(
  "/bookings/:bookingId",
  requireAnyPermission(["bookings.manage", "classes.manage"]),
  (req, res, next) => classesController.updateBooking(req, res, next)
);

export default router;