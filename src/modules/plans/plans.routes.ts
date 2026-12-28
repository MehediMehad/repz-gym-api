import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { PlansController } from './plans.controller';
import { createPlanSchema, planIdParamSchema, updatePlanSchema } from './plans.schema';

const router = Router();

router.use(authenticate);

router.get('/', authorize(UserRole.OWNER, UserRole.MANAGER), PlansController.list);
router.post(
  '/',
  authorize(UserRole.OWNER),
  validate({ body: createPlanSchema }),
  PlansController.create
);
router.patch(
  '/:id',
  authorize(UserRole.OWNER),
  validate({ params: planIdParamSchema, body: updatePlanSchema }),
  PlansController.update
);

export const plansRoutes = router;
