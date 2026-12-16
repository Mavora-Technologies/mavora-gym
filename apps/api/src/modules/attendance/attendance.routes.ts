import { Router } from "express";
import { attendanceController } from "./attendance.controller";
import {
  authenticate,
  requireTenant,
  requirePermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

// Reception Desk & Live Occupancy
router.get("/reception-workspace", requirePermission("attendance.view"), (req, res, next) =>
  attendanceController.receptionWorkspace(req, res, next)
);

// QR Validation, Check-in, Check-out & Authorized Manual Override
router.post("/check-in", requirePermission("attendance.checkin"), (req, res, next) =>
  attendanceController.scanCheckIn(req, res, next)
);
router.post("/check-out", requirePermission("attendance.checkin"), (req, res, next) =>
  attendanceController.checkOut(req, res, next)
);
router.post("/override", requirePermission("attendance.override"), (req, res, next) =>
  attendanceController.manualOverride(req, res, next)
);

// Logs
router.get("/records", requirePermission("attendance.view"), (req, res, next) =>
  attendanceController.listRecords(req, res, next)
);
router.get("/events", requirePermission("attendance.view"), (req, res, next) =>
  attendanceController.listEvents(req, res, next)
);

// Branch Access Policies & Hardware Device Layer
router.get("/policy", requirePermission("attendance.view"), (req, res, next) =>
  attendanceController.getPolicy(req, res, next)
);
router.put("/policy", requirePermission("access_control.manage"), (req, res, next) =>
  attendanceController.upsertPolicy(req, res, next)
);
router.get("/devices", requirePermission("attendance.view"), (req, res, next) =>
  attendanceController.listDevices(req, res, next)
);
router.post("/devices", requirePermission("access_control.manage"), (req, res, next) =>
  attendanceController.registerDevice(req, res, next)
);
router.patch("/devices/:deviceId", requirePermission("access_control.manage"), (req, res, next) =>
  attendanceController.updateDevice(req, res, next)
);

export default router;