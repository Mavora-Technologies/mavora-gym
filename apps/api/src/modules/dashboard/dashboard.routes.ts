import { Router } from "express";
import { dashboardController } from "./dashboard.controller";
import { authenticate, requireTenant } from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

router.get("/overview", (req, res, next) => dashboardController.overview(req, res, next));

export default router;
