// procurement.routes.ts
import { Router } from "express";
import { authenticate, requirePermission } from "../../middleware/auth.middleware";
import { procurementController } from "./procurement.controller";

const router = Router();
router.use(authenticate);

router.get("/overview", requirePermission("inventory.manage"), (req, res, next) =>
  procurementController.overview(req, res, next)
);
router.post("/suppliers", requirePermission("inventory.manage"), (req, res, next) =>
  procurementController.createSupplier(req, res, next)
);
router.post("/purchase-orders", requirePermission("inventory.manage"), (req, res, next) =>
  procurementController.createPurchaseOrder(req, res, next)
);
router.post("/receive-goods", requirePermission("inventory.manage"), (req, res, next) =>
  procurementController.receiveGoods(req, res, next)
);
router.post("/expenses", requirePermission("reports.view"), (req, res, next) =>
  procurementController.createExpense(req, res, next)
);
router.patch("/expenses/:id/review", requirePermission("reports.view"), (req, res, next) =>
  procurementController.reviewExpense(req, res, next)
);

export default router;