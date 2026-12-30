import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { WorkoutLogsController } from './workout-logs.controller';
import {
  listWorkoutLogsQuerySchema,
  upsertWorkoutLogSchema,
  workoutLogIdParamSchema,
} from './workout-logs.schema';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorize(UserRole.OWNER, UserRole.MANAGER, UserRole.TRAINER, UserRole.MEMBER),
  validate({ query: listWorkoutLogsQuerySchema }),
  WorkoutLogsController.list
);

router.post(
  '/',
  authorize(UserRole.MEMBER),
  validate({ body: upsertWorkoutLogSchema }),
  WorkoutLogsController.upsert
);

router.delete(
  '/:id',
  authorize(UserRole.MEMBER),
  validate({ params: workoutLogIdParamSchema }),
  WorkoutLogsController.remove
);

export const workoutLogsRoutes = router;
