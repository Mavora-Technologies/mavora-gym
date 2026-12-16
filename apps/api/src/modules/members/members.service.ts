import crypto from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  branches,
  members,
  memberEmergencyContacts,
  memberDocuments,
  memberNotes,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { membersRepository } from "./members.repository";
import { z } from "zod";
import {
  createMemberSchema,
  updateMemberSchema,
  updateMemberStatusSchema,
  createEmergencyContactSchema,
  createMemberNoteSchema,
  createMemberDocumentSchema,
} from "./members.validation";

function generateQrToken(): string {
  // Non-guessable cryptographic token — contains zero PII
  return `fbm_${crypto.randomBytes(24).toString("hex")}`;
}

export class MembersService {
  private async resolveAuthorizedBranch(auth: AuthContext, requestedBranchId?: string): Promise<string> {
    const tenantId = auth.tenantId!;
    const isOwner = auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
    const targetBranchId = requestedBranchId || auth.activeBranchId || auth.allowedBranchIds[0];

    if (!targetBranchId) {
      throw new BadRequestError("Branch selection is required");
    }

    const [branch] = await db
      .select({ id: branches.id, status: branches.status })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, targetBranchId)))
      .limit(1);

    if (!branch) {
      throw new ForbiddenError("Branch does not belong to your organization");
    }

    if (!isOwner && !auth.allowedBranchIds.includes(targetBranchId)) {
      throw new ForbiddenError("You are not authorized for this branch");
    }

    return branch.id;
  }

  async listMembers(
    auth: AuthContext,
    query: {
      search?: string;
      status?: "active" | "expired" | "frozen" | "suspended" | "cancelled" | "pending" | "archived";
      branchId?: string;
      page: number;
      limit: number;
    }
  ) {
    const tenantId = auth.tenantId!;
    const isOwner = auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");

    let scopedBranchIds: string[] | null = null;
    const targetBranchId = query.branchId || auth.activeBranchId || undefined;

    if (targetBranchId) {
      const validId = await this.resolveAuthorizedBranch(auth, targetBranchId);
      scopedBranchIds = [validId];
    } else if (!isOwner) {
      scopedBranchIds = auth.allowedBranchIds;
    }

    return membersRepository.list({
      tenantId,
      scopedBranchIds,
      search: query.search,
      status: query.status,
      page: query.page,
      limit: query.limit,
    });
  }

  async getMemberProfile(auth: AuthContext, memberId: string) {
    const profile = await membersRepository.getFullProfile({
      tenantId: auth.tenantId!,
      memberId,
      canViewSensitive: auth.permissions.has("members.view_sensitive"),
      canViewAuditLogs: auth.permissions.has("audit_logs.view"),
    });

    if (!profile) {
      throw new NotFoundError("Member not found");
    }

    const isOwner = auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
    if (!isOwner && !auth.allowedBranchIds.includes(profile.member.branchId)) {
      throw new ForbiddenError("You do not have branch access to view this member");
    }

    return profile;
  }

  async registerMember(
    auth: AuthContext,
    input: z.infer<typeof createMemberSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    return db.transaction(async (tx) => {
      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(members)
        .where(eq(members.tenantId, tenantId));

      const nextSeq = (countRow?.count ?? 0) + 1;
      const year = new Date().getFullYear();
      const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
      const memberNumber = `FBM-${year}-${String(nextSeq).padStart(5, "0")}-${suffix}`;

      const [created] = await tx
        .insert(members)
        .values({
          tenantId,
          branchId,
          memberNumber,
          qrToken: generateQrToken(),
          firstName: input.firstName,
          lastName: input.lastName,
          gender: input.gender ?? null,
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
          phone: input.phone,
          email: input.email ? input.email.toLowerCase() : null,
          address: input.address ?? null,
          photoUrl: input.photoUrl || null,
          referralSource: input.referralSource ?? null,
          medicalNotes: input.medicalNotes ?? null,
          safetyNotes: input.safetyNotes ?? null,
          agreementSigned: input.agreementSigned,
          termsAccepted: input.termsAccepted,
          privacyConsent: input.privacyConsent,
          status: "pending", // Remains pending until a paid membership activates it
        })
        .returning();

      if (input.emergencyContact) {
        await tx.insert(memberEmergencyContacts).values({
          tenantId,
          memberId: created.id,
          fullName: input.emergencyContact.fullName,
          relationship: input.emergencyContact.relationship,
          phone: input.emergencyContact.phone,
          email: input.emergencyContact.email || null,
          isPrimary: true,
        });
      }

      await recordAuditLog(
        {
          tenantId,
          branchId,
          userId: auth.userId,
          action: "member.registered",
          resourceType: "member",
          resourceId: created.id,
          ipAddress,
          afterValues: {
            memberNumber: created.memberNumber,
            firstName: created.firstName,
            lastName: created.lastName,
            phone: created.phone,
            status: created.status,
          },
        },
        tx
      );

      return created;
    });
  }

  async updateMember(
    auth: AuthContext,
    memberId: string,
    input: z.infer<typeof updateMemberSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const existing = await membersRepository.findById(tenantId, memberId, tx);
      if (!existing) throw new NotFoundError("Member not found");

      const isOwner = auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
      if (!isOwner && !auth.allowedBranchIds.includes(existing.branchId)) {
        throw new ForbiddenError("You do not have branch access to edit this member");
      }

      let nextBranchId = existing.branchId;
      if (input.branchId && input.branchId !== existing.branchId) {
        nextBranchId = await this.resolveAuthorizedBranch(auth, input.branchId);
      }

      const [updated] = await tx
        .update(members)
        .set({
          branchId: nextBranchId,
          ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
          ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
          ...(input.gender !== undefined ? { gender: input.gender } : {}),
          ...(input.dateOfBirth !== undefined
            ? { dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null }
            : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.email !== undefined ? { email: input.email ? input.email.toLowerCase() : null } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl || null } : {}),
          ...(input.referralSource !== undefined ? { referralSource: input.referralSource } : {}),
          ...(input.medicalNotes !== undefined && auth.permissions.has("members.view_sensitive")
            ? { medicalNotes: input.medicalNotes }
            : {}),
          ...(input.safetyNotes !== undefined && auth.permissions.has("members.view_sensitive")
            ? { safetyNotes: input.safetyNotes }
            : {}),
          ...(input.agreementSigned !== undefined ? { agreementSigned: input.agreementSigned } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(members.tenantId, tenantId), eq(members.id, memberId)))
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: updated.branchId,
          userId: auth.userId,
          action: "member.updated",
          resourceType: "member",
          resourceId: memberId,
          ipAddress,
          beforeValues: {
            firstName: existing.firstName,
            lastName: existing.lastName,
            phone: existing.phone,
            email: existing.email,
            branchId: existing.branchId,
          },
          afterValues: {
            firstName: updated.firstName,
            lastName: updated.lastName,
            phone: updated.phone,
            email: updated.email,
            branchId: updated.branchId,
          },
        },
        tx
      );

      return updated;
    });
  }

  async updateMemberStatus(
    auth: AuthContext,
    memberId: string,
    input: z.infer<typeof updateMemberStatusSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const existing = await membersRepository.findById(tenantId, memberId, tx);
      if (!existing) throw new NotFoundError("Member not found");

      const [updated] = await tx
        .update(members)
        .set({ status: input.status, updatedAt: new Date() })
        .where(and(eq(members.tenantId, tenantId), eq(members.id, memberId)))
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: existing.branchId,
          userId: auth.userId,
          action: input.status === "archived" ? "member.archived" : "member.status_changed",
          resourceType: "member",
          resourceId: memberId,
          ipAddress,
          reason: input.reason,
          beforeValues: { status: existing.status },
          afterValues: { status: updated.status },
        },
        tx
      );

      return updated;
    });
  }

  async rotateQrToken(auth: AuthContext, memberId: string, ipAddress?: string) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const existing = await membersRepository.findById(tenantId, memberId, tx);
      if (!existing) throw new NotFoundError("Member not found");

      const newQrToken = generateQrToken();
      const [updated] = await tx
        .update(members)
        .set({ qrToken: newQrToken, updatedAt: new Date() })
        .where(and(eq(members.tenantId, tenantId), eq(members.id, memberId)))
        .returning();

      await recordAuditLog(
        {
          tenantId,
          branchId: existing.branchId,
          userId: auth.userId,
          action: "member.qr_rotated",
          resourceType: "member",
          resourceId: memberId,
          ipAddress,
          reason: "Security QR membership pass reissued",
        },
        tx
      );

      return { id: updated.id, memberNumber: updated.memberNumber, qrToken: updated.qrToken };
    });
  }

  async addEmergencyContact(
    auth: AuthContext,
    memberId: string,
    input: z.infer<typeof createEmergencyContactSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const existing = await membersRepository.findById(tenantId, memberId);
    if (!existing) throw new NotFoundError("Member not found");

    const [created] = await db
      .insert(memberEmergencyContacts)
      .values({
        tenantId,
        memberId,
        fullName: input.fullName,
        relationship: input.relationship,
        phone: input.phone,
        email: input.email || null,
        isPrimary: input.isPrimary,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: "member.emergency_contact_added",
      resourceType: "member",
      resourceId: memberId,
      ipAddress,
      afterValues: { contactName: created.fullName, relationship: created.relationship },
    });

    return created;
  }

  async addNote(
    auth: AuthContext,
    memberId: string,
    input: z.infer<typeof createMemberNoteSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const existing = await membersRepository.findById(tenantId, memberId);
    if (!existing) throw new NotFoundError("Member not found");

    const [created] = await db
      .insert(memberNotes)
      .values({
        tenantId,
        memberId,
        authorUserId: auth.userId,
        category: input.category,
        content: input.content,
        isRestricted: input.isRestricted,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: "member.note_added",
      resourceType: "member",
      resourceId: memberId,
      ipAddress,
      afterValues: { category: created.category, isRestricted: created.isRestricted },
    });

    return created;
  }

  async addDocument(
    auth: AuthContext,
    memberId: string,
    input: z.infer<typeof createMemberDocumentSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const existing = await membersRepository.findById(tenantId, memberId);
    if (!existing) throw new NotFoundError("Member not found");

    const [created] = await db
      .insert(memberDocuments)
      .values({
        tenantId,
        memberId,
        documentType: input.documentType,
        title: input.title,
        fileUrl: input.fileUrl,
        uploadedByUserId: auth.userId,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: "member.document_added",
      resourceType: "member",
      resourceId: memberId,
      ipAddress,
      afterValues: { documentType: created.documentType, title: created.title },
    });

    return created;
  }
}

export const membersService = new MembersService();