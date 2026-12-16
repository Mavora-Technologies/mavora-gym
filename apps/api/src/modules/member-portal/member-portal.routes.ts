// member-portal.routes.ts
import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { memberPortalController } from "./member-portal.controller";

const router = Router();
router.use(authenticate);

router.get("/overview", (req, res, next) => memberPortalController.overview(req, res, next));
router.patch("/contact", (req, res, next) =>
  memberPortalController.updateContact(req, res, next)
);
router.post("/requests", (req, res, next) =>
  memberPortalController.createRequest(req, res, next)
);

export default router;