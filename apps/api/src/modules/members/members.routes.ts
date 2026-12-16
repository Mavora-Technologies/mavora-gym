import { Router } from "express";
import { membersController } from "./members.controller";
import {
  authenticate,
  requireTenant,
  requirePermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

router.get("/", requirePermission("members.view"), (req, res, next) =>
  membersController.list(req, res, next)
);
router.get("/:memberId", requirePermission("members.view"), (req, res, next) =>
  membersController.getById(req, res, next)
);
router.post("/", requirePermission("members.create"), (req, res, next) =>
  membersController.create(req, res, next)
);
router.patch("/:memberId", requirePermission("members.update"), (req, res, next) =>
  membersController.update(req, res, next)
);
router.patch("/:memberId/status", requirePermission("members.archive"), (req, res, next) =>
  membersController.updateStatus(req, res, next)
);
router.post("/:memberId/rotate-qr", requirePermission("members.update"), (req, res, next) =>
  membersController.rotateQr(req, res, next)
);
router.post("/:memberId/emergency-contacts", requirePermission("members.update"), (req, res, next) =>
  membersController.addEmergencyContact(req, res, next)
);
router.post("/:memberId/notes", requirePermission("members.update"), (req, res, next) =>
  membersController.addNote(req, res, next)
);
router.post("/:memberId/documents", requirePermission("members.update"), (req, res, next) =>
  membersController.addDocument(req, res, next)
);

export default router;