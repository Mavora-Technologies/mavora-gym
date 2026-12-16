import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import {
  branches,
  users,
  gymFacilities,
  gymEquipment,
  equipmentMaintenanceLogs,
  staffCompensationRecords,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import {
  createFacilitySchema,
  createEquipmentSchema,
  updateEquipmentStatusSchema,
  createMaintenanceSchema,
  completeMaintenanceSchema,
  createCompensationSchema,
  updateCompensationStatusSchema,
} from "./facilities.validation";

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export class FacilitiesService {
  private async resolveAuthorizedBranch(auth: AuthContext, requestedBranchId?: string): Promise<string> {
    const tenantId = auth.tenantId!;
    const isAdmin =
      auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");
    const targetBranchId = requestedBranchId || auth.activeBranchId || auth.allowedBranchIds[0];

    if (!targetBranchId) throw new BadRequestError("Branch selection is required");

    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, targetBranchId)))
      .limit(1);

    if (!branch) throw new ForbiddenError("Branch does not belong to your organization");
    if (!isAdmin && !auth.allowedBranchIds.includes(branch.id)) {
      throw new ForbiddenError("You are not authorized for this branch");
    }
    return branch.id;
  }

  // ================= 1. GYM FACILITIES =================

  async listFacilities(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(gymFacilities.tenantId, tenantId)];
    if (branchId) {
      conds.push(eq(gymFacilities.branchId, await this.resolveAuthorizedBranch(auth, branchId)));
    }

    const rows = await db
      .select({
        facility: gymFacilities,
        branchName: branches.name,
      })
      .from(gymFacilities)
      .innerJoin(
        branches,
        and(eq(gymFacilities.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .where(and(...conds))
      .orderBy(gymFacilities.name);

    return rows.map(({ facility, branchName }) => ({
      ...facility,
      branchName,
    }));
  }

  async createFacility(
    auth: AuthContext,
    input: z.infer<typeof createFacilitySchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [dup] = await db
      .select({ id: gymFacilities.id })
      .from(gymFacilities)
      .where(and(eq(gymFacilities.branchId, branchId), eq(gymFacilities.name, input.name)))
      .limit(1);
    if (dup) {
      throw new ConflictError(`Facility "${input.name}" already exists in this branch`);
    }

    const [created] = await db
      .insert(gymFacilities)
      .values({
        tenantId,
        branchId,
        name: input.name,
        zoneType: input.zoneType,
        capacity: input.capacity,
        notes: input.notes ?? null,
        isActive: true,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "facilities.facility_created",
      resourceType: "gym_facility",
      resourceId: created.id,
      ipAddress,
      afterValues: { name: created.name, zoneType: created.zoneType, capacity: created.capacity },
    });

    return created;
  }

  // ================= 2. EQUIPMENT & MAINTENANCE =================

  async listEquipment(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(gymEquipment.tenantId, tenantId)];
    if (branchId) {
      conds.push(eq(gymEquipment.branchId, await this.resolveAuthorizedBranch(auth, branchId)));
    }

    const rows = await db
      .select({
        item: gymEquipment,
        branchName: branches.name,
        facilityName: gymFacilities.name,
      })
      .from(gymEquipment)
      .innerJoin(
        branches,
        and(eq(gymEquipment.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .leftJoin(
        gymFacilities,
        and(eq(gymEquipment.facilityId, gymFacilities.id), eq(gymFacilities.tenantId, tenantId))
      )
      .where(and(...conds))
      .orderBy(desc(gymEquipment.createdAt));

    return rows.map(({ item, branchName, facilityName }) => ({
      ...item,
      branchName,
      facilityName,
      purchaseCost: item.purchaseCostCents / 100,
    }));
  }

  async createEquipment(
    auth: AuthContext,
    input: z.infer<typeof createEquipmentSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);
    const assetTag = input.assetTag.toUpperCase();

    const [dup] = await db
      .select({ id: gymEquipment.id })
      .from(gymEquipment)
      .where(and(eq(gymEquipment.tenantId, tenantId), eq(gymEquipment.assetTag, assetTag)))
      .limit(1);
    if (dup) {
      throw new ConflictError(`Equipment tag "${assetTag}" already exists`);
    }

    if (input.facilityId) {
      const [fac] = await db
        .select({ id: gymFacilities.id })
        .from(gymFacilities)
        .where(and(eq(gymFacilities.tenantId, tenantId), eq(gymFacilities.id, input.facilityId)))
        .limit(1);
      if (!fac) throw new NotFoundError("Selected gym facility not found");
    }

    const [created] = await db
      .insert(gymEquipment)
      .values({
        tenantId,
        branchId,
        facilityId: input.facilityId ?? null,
        name: input.name,
        assetTag,
        category: input.category,
        brand: input.brand ?? null,
        model: input.model ?? null,
        serialNumber: input.serialNumber ?? null,
        purchaseCostCents: toCents(input.purchaseCost),
        purchaseDate: input.purchaseDate ? new Date(input.purchaseDate) : null,
        warrantyExpiresAt: input.warrantyExpiresAt ? new Date(input.warrantyExpiresAt) : null,
        nextMaintenanceDueAt: input.nextMaintenanceDueAt
          ? new Date(input.nextMaintenanceDueAt)
          : null,
        status: "operational",
        notes: input.notes ?? null,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "equipment.created",
      resourceType: "gym_equipment",
      resourceId: created.id,
      ipAddress,
      afterValues: { name: created.name, assetTag: created.assetTag, status: created.status },
    });

    return { ...created, purchaseCost: created.purchaseCostCents / 100 };
  }

  async updateEquipmentStatus(
    auth: AuthContext,
    equipmentId: string,
    input: z.infer<typeof updateEquipmentStatusSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(gymEquipment)
      .where(and(eq(gymEquipment.tenantId, tenantId), eq(gymEquipment.id, equipmentId)))
      .limit(1);
    if (!existing) throw new NotFoundError("Equipment not found");

    const [updated] = await db
      .update(gymEquipment)
      .set({
        status: input.status,
        notes: input.notes !== undefined ? input.notes : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(gymEquipment.id, existing.id))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: "equipment.status_updated",
      resourceType: "gym_equipment",
      resourceId: existing.id,
      ipAddress,
      beforeValues: { status: existing.status },
      afterValues: { status: updated.status },
    });

    return { ...updated, purchaseCost: updated.purchaseCostCents / 100 };
  }

  async listMaintenanceLogs(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(equipmentMaintenanceLogs.tenantId, tenantId)];
    if (branchId) {
      conds.push(
        eq(equipmentMaintenanceLogs.branchId, await this.resolveAuthorizedBranch(auth, branchId))
      );
    }

    const rows = await db
      .select({
        log: equipmentMaintenanceLogs,
        equipmentName: gymEquipment.name,
        assetTag: gymEquipment.assetTag,
        branchName: branches.name,
      })
      .from(equipmentMaintenanceLogs)
      .innerJoin(
        gymEquipment,
        and(
          eq(equipmentMaintenanceLogs.equipmentId, gymEquipment.id),
          eq(gymEquipment.tenantId, tenantId)
        )
      )
      .innerJoin(
        branches,
        and(eq(equipmentMaintenanceLogs.branchId, branches.id), eq(branches.tenantId, tenantId))
      )
      .where(and(...conds))
      .orderBy(desc(equipmentMaintenanceLogs.scheduledFor))
      .limit(100);

    return rows.map(({ log, equipmentName, assetTag, branchName }) => ({
      ...log,
      equipmentName,
      assetTag,
      branchName,
      cost: log.costCents / 100,
    }));
  }

  async scheduleMaintenance(
    auth: AuthContext,
    input: z.infer<typeof createMaintenanceSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [equip] = await tx
        .select()
        .from(gymEquipment)
        .where(and(eq(gymEquipment.tenantId, tenantId), eq(gymEquipment.id, input.equipmentId)))
        .limit(1);
      if (!equip) throw new NotFoundError("Equipment not found");

      const [log] = await tx
        .insert(equipmentMaintenanceLogs)
        .values({
          tenantId,
          branchId: equip.branchId,
          equipmentId: equip.id,
          maintenanceType: input.maintenanceType,
          status: input.maintenanceType === "breakdown" ? "in_progress" : "scheduled",
          summary: input.summary,
          technicianName: input.technicianName ?? null,
          costCents: toCents(input.cost),
          scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : new Date(),
          reportedByUserId: auth.userId,
        })
        .returning();

      if (input.maintenanceType === "breakdown" || input.maintenanceType === "repair") {
        await tx
          .update(gymEquipment)
          .set({ status: "under_maintenance", updatedAt: new Date() })
          .where(eq(gymEquipment.id, equip.id));
      }

      await recordAuditLog(
        {
          tenantId,
          branchId: equip.branchId,
          userId: auth.userId,
          action: "equipment.maintenance_scheduled",
          resourceType: "equipment_maintenance_log",
          resourceId: log.id,
          ipAddress,
          afterValues: {
            equipmentId: equip.id,
            maintenanceType: log.maintenanceType,
            costCents: log.costCents,
          },
        },
        tx
      );

      return { ...log, cost: log.costCents / 100 };
    });
  }

  async completeMaintenance(
    auth: AuthContext,
    maintenanceId: string,
    input: z.infer<typeof completeMaintenanceSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;

    return db.transaction(async (tx) => {
      const [log] = await tx
        .select()
        .from(equipmentMaintenanceLogs)
        .where(
          and(
            eq(equipmentMaintenanceLogs.tenantId, tenantId),
            eq(equipmentMaintenanceLogs.id, maintenanceId)
          )
        )
        .limit(1);
      if (!log) throw new NotFoundError("Maintenance record not found");
      if (log.status === "completed") {
        throw new BadRequestError("Maintenance record is already completed");
      }

      const finalCostCents = input.cost !== undefined ? toCents(input.cost) : log.costCents;
      const now = new Date();

      const [updatedLog] = await tx
        .update(equipmentMaintenanceLogs)
        .set({
          status: "completed",
          costCents: finalCostCents,
          completedAt: now,
        })
        .where(eq(equipmentMaintenanceLogs.id, log.id))
        .returning();

      const equipPatch: Partial<typeof gymEquipment.$inferInsert> = {
        lastMaintainedAt: now,
        updatedAt: now,
      };
      if (input.restoreOperational) {
        equipPatch.status = "operational";
      }
      if (input.nextMaintenanceDueAt) {
        equipPatch.nextMaintenanceDueAt = new Date(input.nextMaintenanceDueAt);
      }

      await tx
        .update(gymEquipment)
        .set(equipPatch)
        .where(eq(gymEquipment.id, log.equipmentId));

      await recordAuditLog(
        {
          tenantId,
          branchId: log.branchId,
          userId: auth.userId,
          action: "equipment.maintenance_completed",
          resourceType: "equipment_maintenance_log",
          resourceId: log.id,
          ipAddress,
          afterValues: { costCents: finalCostCents, restored: input.restoreOperational },
        },
        tx
      );

      return { ...updatedLog, cost: updatedLog.costCents / 100 };
    });
  }

  // ================= 3. STAFF COMPENSATION & COMMISSIONS =================

  async listCompensation(auth: AuthContext, branchId?: string) {
    const tenantId = auth.tenantId!;
    const conds = [eq(staffCompensationRecords.tenantId, tenantId)];
    if (branchId) {
      conds.push(
        eq(staffCompensationRecords.branchId, await this.resolveAuthorizedBranch(auth, branchId))
      );
    }

    const rows = await db
      .select({
        record: staffCompensationRecords,
        branchName: branches.name,
        staffName: sql<string>`${users.firstName} || ' ' || ${users.lastName}`,
      })
      .from(staffCompensationRecords)
      .innerJoin(
        branches,
        and(
          eq(staffCompensationRecords.branchId, branches.id),
          eq(branches.tenantId, tenantId)
        )
      )
      .innerJoin(users, eq(staffCompensationRecords.staffUserId, users.id))
      .where(and(...conds))
      .orderBy(desc(staffCompensationRecords.createdAt))
      .limit(100);

    return rows.map(({ record, branchName, staffName }) => ({
      ...record,
      branchName,
      staffName,
      amount: record.amountCents / 100,
    }));
  }

  async createCompensation(
    auth: AuthContext,
    input: z.infer<typeof createCompensationSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveAuthorizedBranch(auth, input.branchId);

    const [staff] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.tenantId, tenantId), eq(users.id, input.staffUserId)))
      .limit(1);
    if (!staff) throw new NotFoundError("Staff member not found in your organization");

    const [created] = await db
      .insert(staffCompensationRecords)
      .values({
        tenantId,
        branchId,
        staffUserId: staff.id,
        compensationType: input.compensationType,
        periodLabel: input.periodLabel,
        amountCents: toCents(input.amount),
        notes: input.notes ?? null,
        status: "pending",
        createdByUserId: auth.userId,
      })
      .returning();

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "staff.compensation_created",
      resourceType: "staff_compensation_record",
      resourceId: created.id,
      ipAddress,
      afterValues: {
        staffUserId: staff.id,
        compensationType: created.compensationType,
        amountCents: created.amountCents,
      },
    });

    return { ...created, amount: created.amountCents / 100 };
  }

  async updateCompensationStatus(
    auth: AuthContext,
    recordId: string,
    input: z.infer<typeof updateCompensationStatusSchema>,
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const [existing] = await db
      .select()
      .from(staffCompensationRecords)
      .where(
        and(
          eq(staffCompensationRecords.tenantId, tenantId),
          eq(staffCompensationRecords.id, recordId)
        )
      )
      .limit(1);
    if (!existing) throw new NotFoundError("Compensation record not found");

    const [updated] = await db
      .update(staffCompensationRecords)
      .set({
        status: input.status,
        approvedByUserId: auth.userId,
        paidAt: input.status === "paid" ? new Date() : existing.paidAt,
      })
      .where(eq(staffCompensationRecords.id, existing.id))
      .returning();

    await recordAuditLog({
      tenantId,
      branchId: existing.branchId,
      userId: auth.userId,
      action: `staff.compensation_${input.status}`,
      resourceType: "staff_compensation_record",
      resourceId: existing.id,
      ipAddress,
      beforeValues: { status: existing.status },
      afterValues: { status: updated.status },
    });

    return { ...updated, amount: updated.amountCents / 100 };
  }
}

export const facilitiesService = new FacilitiesService();