import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { ProgressController } from './progress.controller';
import {
  createProgressSchema,
  listProgressQuerySchema,
  progressIdParamSchema,
} from './progress.schema';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorize(UserRole.OWNER, UserRole.MANAGER, UserRole.TRAINER, UserRole.MEMBER),
  validate({ query: listProgressQuerySchema }),
  ProgressController.list
);

router.post(
  '/',
  authorize(UserRole.MEMBER),
  validate({ body: createProgressSchema }),
  ProgressController.create
);

router.delete(
  '/:id',
  authorize(UserRole.OWNER, UserRole.MEMBER),
  validate({ params: progressIdParamSchema }),
  ProgressController.remove
);

export const progressRoutes = router;
