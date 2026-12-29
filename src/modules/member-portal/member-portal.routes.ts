import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { publicJoinRateLimiter } from '../../middlewares/rateLimiter';
import { validate } from '../../middlewares/validate';
import { MemberPortalController } from './member-portal.controller';
import {
  memberProfileUpdateSchema,
  memberReceiptParamSchema,
  memberRenewSchema,
} from './member-portal.schema';

const router = Router();

router.use(authenticate, authorize(UserRole.MEMBER));

router.get('/dashboard', MemberPortalController.dashboard);
router.get('/payments', MemberPortalController.payments);
router.get(
  '/payments/:id/receipt',
  validate({ params: memberReceiptParamSchema }),
  MemberPortalController.receipt
);
router.post(
  '/renew',
  publicJoinRateLimiter,
  validate({ body: memberRenewSchema }),
  MemberPortalController.renew
);
router.get('/attendance', MemberPortalController.attendance);
router.get('/workout', MemberPortalController.workout);
router.patch(
  '/profile',
  validate({ body: memberProfileUpdateSchema }),
  MemberPortalController.updateProfile
);

export const memberPortalRoutes = router;
