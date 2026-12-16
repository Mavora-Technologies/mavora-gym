import { Request, Response, NextFunction } from "express";
import { facilitiesService } from "./facilities.service";
import {
  createFacilitySchema,
  createEquipmentSchema,
  updateEquipmentStatusSchema,
  createMaintenanceSchema,
  completeMaintenanceSchema,
  createCompensationSchema,
  updateCompensationStatusSchema,
} from "./facilities.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

export class FacilitiesController {
  async listFacilities(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await facilitiesService.listFacilities(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createFacility(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createFacilitySchema.parse(req.body);
      const data = await facilitiesService.createFacility(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listEquipment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await facilitiesService.listEquipment(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createEquipment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createEquipmentSchema.parse(req.body);
      const data = await facilitiesService.createEquipment(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateEquipmentStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const equipmentId = getParam(req.params.equipmentId);
      const payload = updateEquipmentStatusSchema.parse(req.body);
      const data = await facilitiesService.updateEquipmentStatus(
        req.auth!,
        equipmentId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listMaintenance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await facilitiesService.listMaintenanceLogs(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async scheduleMaintenance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createMaintenanceSchema.parse(req.body);
      const data = await facilitiesService.scheduleMaintenance(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async completeMaintenance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const maintenanceId = getParam(req.params.maintenanceId);
      const payload = completeMaintenanceSchema.parse(req.body);
      const data = await facilitiesService.completeMaintenance(
        req.auth!,
        maintenanceId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listCompensation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await facilitiesService.listCompensation(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createCompensation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createCompensationSchema.parse(req.body);
      const data = await facilitiesService.createCompensation(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateCompensationStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const recordId = getParam(req.params.recordId);
      const payload = updateCompensationStatusSchema.parse(req.body);
      const data = await facilitiesService.updateCompensationStatus(
        req.auth!,
        recordId,
        payload,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const facilitiesController = new FacilitiesController();