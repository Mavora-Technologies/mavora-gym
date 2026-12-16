import { Request, Response, NextFunction } from "express";
import { fitnessService } from "./fitness.service";
import {
  createTrainerSchema,
  updateTrainerSchema,
  setTrainerAvailabilitySchema,
  assignTrainerSchema,
  createPtPackageSchema,
  schedulePtSessionSchema,
  updatePtSessionStatusSchema,
  createExerciseSchema,
  createWorkoutPlanSchema,
  createFitnessAssessmentSchema,
} from "./fitness.validation";

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

export class FitnessController {
  async listTrainers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await fitnessService.listTrainers(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createTrainer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createTrainerSchema.parse(req.body);
      const data = await fitnessService.createTrainer(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateTrainer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const trainerId = getParam(req.params.trainerId);
      const payload = updateTrainerSchema.parse(req.body);
      const data = await fitnessService.updateTrainer(req.auth!, trainerId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async setAvailability(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const trainerId = getParam(req.params.trainerId);
      const payload = setTrainerAvailabilitySchema.parse(req.body);
      const data = await fitnessService.setAvailability(req.auth!, trainerId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listAssignments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const trainerId = typeof req.query.trainerId === "string" ? req.query.trainerId : undefined;
      const memberId = typeof req.query.memberId === "string" ? req.query.memberId : undefined;
      const data = await fitnessService.listAssignments(req.auth!, { trainerId, memberId });
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async assignTrainer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = assignTrainerSchema.parse(req.body);
      const data = await fitnessService.assignTrainer(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listPackages(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await fitnessService.listPtPackages(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createPackage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createPtPackageSchema.parse(req.body);
      const data = await fitnessService.createPtPackage(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const data = await fitnessService.listSessions(req.auth!, branchId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async scheduleSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = schedulePtSessionSchema.parse(req.body);
      const data = await fitnessService.scheduleSession(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async updateSessionStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const sessionId = getParam(req.params.sessionId);
      const payload = updatePtSessionStatusSchema.parse(req.body);
      const data = await fitnessService.updateSessionStatus(req.auth!, sessionId, payload, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listCommissions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const data = await fitnessService.listCommissions(req.auth!, status);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async approveCommission(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const commissionId = getParam(req.params.commissionId);
      const data = await fitnessService.approveCommission(req.auth!, commissionId, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listExercises(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const category = typeof req.query.category === "string" ? req.query.category : undefined;
      const data = await fitnessService.listExercises(req.auth!, category);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createExercise(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createExerciseSchema.parse(req.body);
      const data = await fitnessService.createExercise(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listWorkoutPlans(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const memberId = typeof req.query.memberId === "string" ? req.query.memberId : undefined;
      const data = await fitnessService.listWorkoutPlans(req.auth!, memberId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createWorkoutPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createWorkoutPlanSchema.parse(req.body);
      const data = await fitnessService.createWorkoutPlan(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async listAssessments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const memberId = typeof req.query.memberId === "string" ? req.query.memberId : undefined;
      const data = await fitnessService.listAssessments(req.auth!, memberId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async createAssessment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const payload = createFitnessAssessmentSchema.parse(req.body);
      const data = await fitnessService.createAssessment(req.auth!, payload, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const fitnessController = new FitnessController();