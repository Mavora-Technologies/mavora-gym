import { Request, Response, NextFunction } from "express";
import { membersService } from "./members.service";
import {
  createMemberSchema,
  updateMemberSchema,
  updateMemberStatusSchema,
  createEmergencyContactSchema,
  createMemberNoteSchema,
  createMemberDocumentSchema,
} from "./members.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

const VALID_STATUSES = new Set([
  "active",
  "expired",
  "frozen",
  "suspended",
  "cancelled",
  "pending",
  "archived",
]);

export class MembersController {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;
      const rawStatus = typeof req.query.status === "string" ? req.query.status : undefined;
      const status = rawStatus && VALID_STATUSES.has(rawStatus)
        ? (rawStatus as "active" | "expired" | "frozen" | "suspended" | "cancelled" | "pending" | "archived")
        : undefined;
      const branchId = typeof req.query.branchId === "string" && req.query.branchId ? req.query.branchId : undefined;

      const data = await membersService.listMembers(req.auth!, {
        search,
        status,
        branchId,
        page,
        limit,
      });

      res.status(200).json({
        success: true,
        data: data.items,
        meta: { page, limit, total: data.total, totalPages: Math.ceil(data.total / limit) },
      });
    } catch (err) {
      next(err);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const memberId = getParam(req.params.memberId);
      const profile = await membersService.getMemberProfile(req.auth!, memberId);
      res.status(200).json({ success: true, data: profile });
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createMemberSchema.parse(req.body);
      const member = await membersService.registerMember(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data: member });
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const memberId = getParam(req.params.memberId);
      const payload = updateMemberSchema.parse(req.body);
      const member = await membersService.updateMember(req.auth!, memberId, payload, req.ip);
      res.status(200).json({ success: true, data: member });
    } catch (err) {
      next(err);
    }
  }

  async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const memberId = getParam(req.params.memberId);
      const payload = updateMemberStatusSchema.parse(req.body);
      const member = await membersService.updateMemberStatus(req.auth!, memberId, payload, req.ip);
      res.status(200).json({ success: true, data: member });
    } catch (err) {
      next(err);
    }
  }

  async rotateQr(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const memberId = getParam(req.params.memberId);
      const result = await membersService.rotateQrToken(req.auth!, memberId, req.ip);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  async addEmergencyContact(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const memberId = getParam(req.params.memberId);
      const payload = createEmergencyContactSchema.parse(req.body);
      const contact = await membersService.addEmergencyContact(req.auth!, memberId, payload, req.ip);
      res.status(201).json({ success: true, data: contact });
    } catch (err) {
      next(err);
    }
  }

  async addNote(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const memberId = getParam(req.params.memberId);
      const payload = createMemberNoteSchema.parse(req.body);
      const note = await membersService.addNote(req.auth!, memberId, payload, req.ip);
      res.status(201).json({ success: true, data: note });
    } catch (err) {
      next(err);
    }
  }

  async addDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const memberId = getParam(req.params.memberId);
      const payload = createMemberDocumentSchema.parse(req.body);
      const doc = await membersService.addDocument(req.auth!, memberId, payload, req.ip);
      res.status(201).json({ success: true, data: doc });
    } catch (err) {
      next(err);
    }
  }
}

export const membersController = new MembersController();