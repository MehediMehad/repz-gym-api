import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { AnalyticsController } from './analytics.controller';
import { analyticsOverviewQuerySchema } from './analytics.schema';

const router = Router();

router.use(authenticate);

router.get(
  '/overview',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ query: analyticsOverviewQuerySchema }),
  AnalyticsController.overview
);

export const analyticsRoutes = router;
