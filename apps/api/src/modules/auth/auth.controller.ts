import { Request, Response, NextFunction } from "express";
import { authService } from "./auth.service";
import {
  registerOrganizationSchema,
  loginSchema,
  refreshSchema,
} from "./auth.validation";
import { UnauthorizedError } from "../../utils/errors";

export class AuthController {
  async registerOrganization(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = registerOrganizationSchema.parse(req.body);
      const result = await authService.registerOrganization(payload, {
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = loginSchema.parse(req.body);
      const tokens = await authService.login(payload, {
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });
      res.status(200).json({ success: true, data: tokens });
    } catch (err) {
      next(err);
    }
  }

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = refreshSchema.parse(req.body);
      const tokens = await authService.refresh(payload.refreshToken);
      res.status(200).json({ success: true, data: tokens });
    } catch (err) {
      next(err);
    }
  }

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.auth) {
        throw new UnauthorizedError("Authentication required");
      }
      await authService.logout(
        req.auth.sessionId,
        req.auth.tenantId,
        req.auth.userId,
        req.ip
      );
      res.status(200).json({ success: true, message: "Signed out successfully" });
    } catch (err) {
      next(err);
    }
  }

  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.auth) {
        throw new UnauthorizedError("Authentication required");
      }
      const profile = await authService.getMe(req.auth.userId, req.auth.tenantId);
      res.status(200).json({ success: true, data: profile });
    } catch (err) {
      next(err);
    }
  }
}

export const authController = new AuthController();
