import { Router } from "express";
import { inventoryController } from "./inventory.controller";
import {
  authenticate,
  requireTenant,
  requireAnyPermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

router.get(
  "/suppliers",
  requireAnyPermission(["inventory.manage", "pos.sell", "reports.view"]),
  (req, res, next) => inventoryController.listSuppliers(req, res, next)
);
router.post(
  "/suppliers",
  requireAnyPermission(["inventory.manage", "settings.manage"]),
  (req, res, next) => inventoryController.createSupplier(req, res, next)
);

router.get(
  "/products",
  requireAnyPermission(["inventory.manage", "pos.sell", "reports.view"]),
  (req, res, next) => inventoryController.listProducts(req, res, next)
);
router.post(
  "/products",
  requireAnyPermission(["inventory.manage", "settings.manage"]),
  (req, res, next) => inventoryController.createProduct(req, res, next)
);

router.get(
  "/movements",
  requireAnyPermission(["inventory.manage", "reports.view"]),
  (req, res, next) => inventoryController.listMovements(req, res, next)
);
router.post(
  "/adjustments",
  requireAnyPermission(["inventory.manage"]),
  (req, res, next) => inventoryController.adjustStock(req, res, next)
);

router.get(
  "/purchase-orders",
  requireAnyPermission(["inventory.manage", "reports.view"]),
  (req, res, next) => inventoryController.listPurchaseOrders(req, res, next)
);
router.post(
  "/purchase-orders",
  requireAnyPermission(["inventory.manage"]),
  (req, res, next) => inventoryController.createPurchaseOrder(req, res, next)
);
router.post(
  "/purchase-orders/:poId/receive",
  requireAnyPermission(["inventory.manage"]),
  (req, res, next) => inventoryController.receivePurchaseOrder(req, res, next)
);

export default router;