import { Router } from "express";
import { facilitiesController } from "./facilities.controller";
import {
  authenticate,
  requireTenant,
  requireAnyPermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

// Facilities
router.get(
  "/facilities",
  requireAnyPermission(["branches.view", "settings.manage", "employees.view"]),
  (req, res, next) => facilitiesController.listFacilities(req, res, next)
);
router.post(
  "/facilities",
  requireAnyPermission(["branches.manage", "settings.manage"]),
  (req, res, next) => facilitiesController.createFacility(req, res, next)
);

// Equipment
router.get(
  "/equipment",
  requireAnyPermission(["branches.view", "settings.manage", "employees.view"]),
  (req, res, next) => facilitiesController.listEquipment(req, res, next)
);
router.post(
  "/equipment",
  requireAnyPermission(["settings.manage", "branches.manage"]),
  (req, res, next) => facilitiesController.createEquipment(req, res, next)
);
router.patch(
  "/equipment/:equipmentId/status",
  requireAnyPermission(["settings.manage", "branches.manage"]),
  (req, res, next) => facilitiesController.updateEquipmentStatus(req, res, next)
);

// Maintenance logs
router.get(
  "/maintenance",
  requireAnyPermission(["branches.view", "settings.manage", "employees.view"]),
  (req, res, next) => facilitiesController.listMaintenance(req, res, next)
);
router.post(
  "/maintenance",
  requireAnyPermission(["settings.manage", "branches.manage", "employees.view"]),
  (req, res, next) => facilitiesController.scheduleMaintenance(req, res, next)
);
router.patch(
  "/maintenance/:maintenanceId/complete",
  requireAnyPermission(["settings.manage", "branches.manage"]),
  (req, res, next) => facilitiesController.completeMaintenance(req, res, next)
);

// Staff compensation & trainer commissions
router.get(
  "/compensation",
  requireAnyPermission(["employees.view", "reports.view", "settings.manage"]),
  (req, res, next) => facilitiesController.listCompensation(req, res, next)
);
router.post(
  "/compensation",
  requireAnyPermission(["employees.manage", "settings.manage"]),
  (req, res, next) => facilitiesController.createCompensation(req, res, next)
);
router.patch(
  "/compensation/:recordId/status",
  requireAnyPermission(["employees.manage", "settings.manage"]),
  (req, res, next) => facilitiesController.updateCompensationStatus(req, res, next)
);

export default router;