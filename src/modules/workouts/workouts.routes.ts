import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { WorkoutsController } from './workouts.controller';
import {
  assignWorkoutSchema,
  createWorkoutPlanSchema,
  updateWorkoutPlanSchema,
  workoutIdParamSchema,
} from './workouts.schema';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorize(UserRole.OWNER, UserRole.MANAGER, UserRole.TRAINER),
  WorkoutsController.list
);
router.post(
  '/',
  authorize(UserRole.OWNER, UserRole.TRAINER),
  validate({ body: createWorkoutPlanSchema }),
  WorkoutsController.create
);
router.patch(
  '/:id',
  authorize(UserRole.OWNER, UserRole.TRAINER),
  validate({ params: workoutIdParamSchema, body: updateWorkoutPlanSchema }),
  WorkoutsController.update
);
router.post(
  '/assign',
  authorize(UserRole.OWNER, UserRole.TRAINER),
  validate({ body: assignWorkoutSchema }),
  WorkoutsController.assign
);

export const workoutsRoutes = router;
