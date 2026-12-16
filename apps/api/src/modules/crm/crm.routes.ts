import { Router } from "express";
import { crmController } from "./crm.controller";
import {
  authenticate,
  requireTenant,
  requireAnyPermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

// Tickets (feedback, complaints, enquiries, follow-ups)
router.get(
  "/tickets",
  requireAnyPermission(["members.view", "attendance.checkin", "settings.manage"]),
  (req, res, next) => crmController.listTickets(req, res, next)
);
router.post(
  "/tickets",
  requireAnyPermission(["members.view", "members.create", "attendance.checkin"]),
  (req, res, next) => crmController.createTicket(req, res, next)
);
router.patch(
  "/tickets/:ticketId/status",
  requireAnyPermission(["members.update", "settings.manage", "attendance.checkin"]),
  (req, res, next) => crmController.updateTicketStatus(req, res, next)
);

// Referrals
router.get(
  "/referrals",
  requireAnyPermission(["members.view", "attendance.checkin"]),
  (req, res, next) => crmController.listReferrals(req, res, next)
);
router.post(
  "/referrals",
  requireAnyPermission(["members.create", "members.view", "attendance.checkin"]),
  (req, res, next) => crmController.createReferral(req, res, next)
);

// Notifications & outbound communications
router.get(
  "/notifications",
  requireAnyPermission(["members.view", "attendance.checkin", "settings.manage"]),
  (req, res, next) => crmController.listNotifications(req, res, next)
);
router.post(
  "/notifications",
  requireAnyPermission(["members.update", "settings.manage", "attendance.checkin"]),
  (req, res, next) => crmController.dispatchNotification(req, res, next)
);
router.patch(
  "/notifications/:notificationId/read",
  requireAnyPermission(["members.view", "attendance.checkin", "settings.manage"]),
  (req, res, next) => crmController.markNotificationRead(req, res, next)
);

// Retention follow-up tasks
router.get(
  "/retention",
  requireAnyPermission(["members.view", "reports.view", "settings.manage"]),
  (req, res, next) => crmController.listRetentionTasks(req, res, next)
);
router.post(
  "/retention",
  requireAnyPermission(["members.update", "reports.view", "settings.manage"]),
  (req, res, next) => crmController.createRetentionTask(req, res, next)
);
router.patch(
  "/retention/:taskId/status",
  requireAnyPermission(["members.update", "reports.view", "settings.manage"]),
  (req, res, next) => crmController.updateRetentionTaskStatus(req, res, next)
);

export default router;