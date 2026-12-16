import { Router } from "express";
import { rbacController } from "./rbac.controller";
import {
  authenticate,
  requireTenant,
  requirePermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

router.get("/permissions", requirePermission("employees.view"), (req, res, next) =>
  rbacController.listPermissions(req, res, next)
);
router.get("/roles", requirePermission("employees.view"), (req, res, next) =>
  rbacController.listRoles(req, res, next)
);
router.post("/roles", requirePermission("roles.manage"), (req, res, next) =>
  rbacController.createRole(req, res, next)
);
router.patch("/roles/:roleId/permissions", requirePermission("roles.manage"), (req, res, next) =>
  rbacController.updateRolePermissions(req, res, next)
);

router.get("/staff", requirePermission("employees.view"), (req, res, next) =>
  rbacController.listStaff(req, res, next)
);
router.post("/staff", requirePermission("employees.manage"), (req, res, next) =>
  rbacController.createStaff(req, res, next)
);
router.patch("/staff/:userId/access", requirePermission("employees.manage"), (req, res, next) =>
  rbacController.updateStaffAccess(req, res, next)
);

export default router;