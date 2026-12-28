import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { MembershipsController } from './memberships.controller';
import { assignMembershipSchema, membershipIdParamSchema } from './memberships.schema';

const router = Router();

router.use(authenticate);

router.post(
  '/assign',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ body: assignMembershipSchema }),
  MembershipsController.assign
);
router.patch(
  '/:id/cancel',
  authorize(UserRole.OWNER),
  validate({ params: membershipIdParamSchema }),
  MembershipsController.cancel
);

export const membershipsRoutes = router;
