import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { TrainersController } from './trainers.controller';
import {
  assignMemberTrainerSchema,
  trainerIdParamSchema,
  updateTrainerSchema,
} from './trainers.schema';

const router = Router();

router.use(authenticate);

router.get('/', authorize(UserRole.OWNER, UserRole.MANAGER), TrainersController.list);
router.post(
  '/assign-member',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ body: assignMemberTrainerSchema }),
  TrainersController.assignMember
);
router.patch(
  '/:id',
  authorize(UserRole.OWNER),
  validate({ params: trainerIdParamSchema, body: updateTrainerSchema }),
  TrainersController.update
);

export const trainersRoutes = router;
