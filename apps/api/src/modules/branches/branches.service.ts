import { db } from "../../db";
import { branchesRepository } from "./branches.repository";
import { recordAuditLog } from "../../services/audit.service";
import { NotFoundError, BadRequestError } from "../../utils/errors";
import { AuthContext } from "../../middleware/auth.middleware";
import { z } from "zod";
import {
  createBranchSchema,
  updateBranchSchema,
  updateBranchStatusSchema,
} from "./branches.validation";

export class BranchesService {
  async listBranches(
    auth: AuthContext,
    query: { search?: string; status?: "active" | "inactive" | "archived"; page: number; limit: number }
  ) {
    const isOwner = auth.roleSlugs.includes("gym_owner");
    return branchesRepository.list({
      tenantId: auth.tenantId!,
      allowedBranchIds: isOwner ? null : auth.allowedBranchIds,
      search: query.search,
      status: query.status,
      page: query.page,
      limit: query.limit,
    });
  }

  async getBranch(auth: AuthContext, branchId: string) {
    const branch = await branchesRepository.findById(auth.tenantId!, branchId);
    if (!branch) throw new NotFoundError("Branch not found");
    return branch;
  }

  async createBranch(
    auth: AuthContext,
    input: z.infer<typeof createBranchSchema>,
    ipAddress?: string
  ) {
    return db.transaction(async (tx) => {
      const created = await branchesRepository.create(
        auth.tenantId!,
        auth.userId,
        input,
        tx
      );

      await recordAuditLog(
        {
          tenantId: auth.tenantId!,
          branchId: created.id,
          userId: auth.userId,
          action: "branch.created",
          resourceType: "branch",
          resourceId: created.id,
          ipAddress,
          afterValues: created as unknown as Record<string, unknown>,
        },
        tx
      );

      return created;
    });
  }

  async updateBranch(
    auth: AuthContext,
    branchId: string,
    input: z.infer<typeof updateBranchSchema>,
    ipAddress?: string
  ) {
    return db.transaction(async (tx) => {
      const existing = await branchesRepository.findById(auth.tenantId!, branchId, tx);
      if (!existing) throw new NotFoundError("Branch not found");

      const updated = await branchesRepository.update(
        auth.tenantId!,
        branchId,
        {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.email !== undefined ? { email: input.email || null } : {}),
          ...(input.isHeadquarters !== undefined ? { isHeadquarters: input.isHeadquarters } : {}),
        },
        tx
      );

      await recordAuditLog(
        {
          tenantId: auth.tenantId!,
          branchId,
          userId: auth.userId,
          action: "branch.updated",
          resourceType: "branch",
          resourceId: branchId,
          ipAddress,
          beforeValues: existing as unknown as Record<string, unknown>,
          afterValues: updated as unknown as Record<string, unknown>,
        },
        tx
      );

      return updated;
    });
  }

  async updateStatus(
    auth: AuthContext,
    branchId: string,
    input: z.infer<typeof updateBranchStatusSchema>,
    ipAddress?: string
  ) {
    return db.transaction(async (tx) => {
      const existing = await branchesRepository.findById(auth.tenantId!, branchId, tx);
      if (!existing) throw new NotFoundError("Branch not found");
      if (existing.isHeadquarters && input.status !== "active") {
        throw new BadRequestError("Cannot deactivate or archive the Headquarters branch");
      }

      const updated = await branchesRepository.update(
        auth.tenantId!,
        branchId,
        { status: input.status },
        tx
      );

      await recordAuditLog(
        {
          tenantId: auth.tenantId!,
          branchId,
          userId: auth.userId,
          action: "branch.status_changed",
          resourceType: "branch",
          resourceId: branchId,
          ipAddress,
          reason: input.reason,
          beforeValues: { status: existing.status },
          afterValues: { status: input.status },
        },
        tx
      );

      return updated;
    });
  }
}

export const branchesService = new BranchesService();