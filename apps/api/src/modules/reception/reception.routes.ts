// reception.routes.ts
import { Router } from "express";
import { authenticate, requirePermission } from "../../middleware/auth.middleware";
import { receptionController } from "./reception.controller";

const router = Router();
router.use(authenticate);

router.get("/overview", requirePermission("attendance.checkin"), (req, res, next) =>
  receptionController.overview(req, res, next)
);

router.post("/checkin", requirePermission("attendance.checkin"), (req, res, next) =>
  receptionController.checkinOrValidate(req, res, next)
);

router.post("/book-class", requirePermission("attendance.checkin"), (req, res, next) =>
  receptionController.quickBookClass(req, res, next)
);

export default router;