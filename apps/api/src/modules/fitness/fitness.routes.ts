import { Router } from "express";
import { fitnessController } from "./fitness.controller";
import {
  authenticate,
  requireTenant,
  requirePermission,
  requireAnyPermission,
} from "../../middleware/auth.middleware";

const router = Router();
router.use(authenticate, requireTenant);

// Trainers & Availability
router.get(
  "/trainers",
  requireAnyPermission(["trainers.manage", "members.view", "bookings.manage"]),
  (req, res, next) => fitnessController.listTrainers(req, res, next)
);
router.post("/trainers", requirePermission("trainers.manage"), (req, res, next) =>
  fitnessController.createTrainer(req, res, next)
);
router.patch("/trainers/:trainerId", requirePermission("trainers.manage"), (req, res, next) =>
  fitnessController.updateTrainer(req, res, next)
);
router.put(
  "/trainers/:trainerId/availability",
  requirePermission("trainers.manage"),
  (req, res, next) => fitnessController.setAvailability(req, res, next)
);

// Client Assignments
router.get(
  "/assignments",
  requireAnyPermission(["trainers.manage", "members.view", "workout_plans.manage"]),
  (req, res, next) => fitnessController.listAssignments(req, res, next)
);
router.post("/assignments", requirePermission("trainers.manage"), (req, res, next) =>
  fitnessController.assignTrainer(req, res, next)
);

// PT Packages & Conflict-Checked Sessions
router.get(
  "/packages",
  requireAnyPermission(["trainers.manage", "members.view", "pos.sell"]),
  (req, res, next) => fitnessController.listPackages(req, res, next)
);
router.post("/packages", requirePermission("trainers.manage"), (req, res, next) =>
  fitnessController.createPackage(req, res, next)
);

router.get(
  "/sessions",
  requireAnyPermission(["trainers.manage", "bookings.manage", "members.view"]),
  (req, res, next) => fitnessController.listSessions(req, res, next)
);
router.post(
  "/sessions",
  requireAnyPermission(["trainers.manage", "bookings.manage"]),
  (req, res, next) => fitnessController.scheduleSession(req, res, next)
);
router.patch(
  "/sessions/:sessionId/status",
  requireAnyPermission(["trainers.manage", "bookings.manage"]),
  (req, res, next) => fitnessController.updateSessionStatus(req, res, next)
);

// Commissions
router.get(
  "/commissions",
  requireAnyPermission(["trainers.manage", "commissions.approve", "reports.view"]),
  (req, res, next) => fitnessController.listCommissions(req, res, next)
);
router.post(
  "/commissions/:commissionId/approve",
  requirePermission("commissions.approve"),
  (req, res, next) => fitnessController.approveCommission(req, res, next)
);

// Exercise Library, Workout Plans & Fitness Assessments
router.get(
  "/exercises",
  requireAnyPermission(["workout_plans.manage", "trainers.manage", "members.view"]),
  (req, res, next) => fitnessController.listExercises(req, res, next)
);
router.post("/exercises", requirePermission("workout_plans.manage"), (req, res, next) =>
  fitnessController.createExercise(req, res, next)
);

router.get(
  "/workout-plans",
  requireAnyPermission(["workout_plans.manage", "trainers.manage", "members.view"]),
  (req, res, next) => fitnessController.listWorkoutPlans(req, res, next)
);
router.post("/workout-plans", requirePermission("workout_plans.manage"), (req, res, next) =>
  fitnessController.createWorkoutPlan(req, res, next)
);

router.get(
  "/assessments",
  requireAnyPermission(["fitness_assessments.manage", "trainers.manage", "members.view"]),
  (req, res, next) => fitnessController.listAssessments(req, res, next)
);
router.post(
  "/assessments",
  requirePermission("fitness_assessments.manage"),
  (req, res, next) => fitnessController.createAssessment(req, res, next)
);

export default router;