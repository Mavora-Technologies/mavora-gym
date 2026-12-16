import { Request, Response, NextFunction } from "express";
import { inventoryService } from "./inventory.service";
import {
  createSupplierSchema,
  createProductSchema,
  adjustStockSchema,
  createPurchaseOrderSchema,
  receivePurchaseOrderSchema,
} from "./inventory.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

export class InventoryController {
  async listSuppliers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await inventoryService.listSuppliers(req.auth!);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createSupplierSchema.parse(req.body);
      const data = await inventoryService.createSupplier(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listProducts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await inventoryService.listProducts(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createProduct(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createProductSchema.parse(req.body);
      const data = await inventoryService.createProduct(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async adjustStock(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = adjustStockSchema.parse(req.body);
      const data = await inventoryService.adjustStock(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listMovements(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await inventoryService.listStockMovements(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listPurchaseOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await inventoryService.listPurchaseOrders(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createPurchaseOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createPurchaseOrderSchema.parse(req.body);
      const data = await inventoryService.createPurchaseOrder(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async receivePurchaseOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const poId = getParam(req.params.poId);
      const payload = receivePurchaseOrderSchema.parse(req.body);
      const data = await inventoryService.receivePurchaseOrder(req.auth!, poId, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const inventoryController = new InventoryController();