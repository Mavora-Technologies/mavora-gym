import { Router } from "express";
import { authController } from "./auth.controller";
import { authenticate } from "../../middleware/auth.middleware";

const router = Router();

router.post("/register-organization", (req, res, next) =>
  authController.registerOrganization(req, res, next)
);
router.post("/login", (req, res, next) => authController.login(req, res, next));
router.post("/refresh", (req, res, next) => authController.refresh(req, res, next));
router.post("/logout", authenticate, (req, res, next) => authController.logout(req, res, next));
router.get("/me", authenticate, (req, res, next) => authController.me(req, res, next));

export { router };
export default router;
