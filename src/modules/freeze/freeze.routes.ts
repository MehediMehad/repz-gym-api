import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { FreezeController } from './freeze.controller';
import { createFreezeSchema, freezeIdParamSchema, reviewFreezeSchema } from './freeze.schema';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorize(UserRole.OWNER, UserRole.MANAGER, UserRole.MEMBER),
  FreezeController.list
);

router.post(
  '/',
  authorize(UserRole.MEMBER),
  validate({ body: createFreezeSchema }),
  FreezeController.create
);

router.patch(
  '/:id/review',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ params: freezeIdParamSchema, body: reviewFreezeSchema }),
  FreezeController.review
);

export const freezeRoutes = router;
