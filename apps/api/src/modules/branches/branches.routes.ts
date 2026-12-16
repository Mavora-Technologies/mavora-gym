import { Router } from "express";
import { branchesController } from "./branches.controller";
import {
  authenticate,
  requireTenant,
  requirePermission,
  requireBranchAccess,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

router.get("/", requirePermission("branches.view"), (req, res, next) =>
  branchesController.list(req, res, next)
);
router.get(
  "/:branchId",
  requirePermission("branches.view"),
  requireBranchAccess("branchId"),
  (req, res, next) => branchesController.getById(req, res, next)
);
router.post("/", requirePermission("branches.manage"), (req, res, next) =>
  branchesController.create(req, res, next)
);
router.patch("/:branchId", requirePermission("branches.manage"), (req, res, next) =>
  branchesController.update(req, res, next)
);
router.patch("/:branchId/status", requirePermission("branches.manage"), (req, res, next) =>
  branchesController.updateStatus(req, res, next)
);

export default router;