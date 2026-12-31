import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { DietsController } from './diets.controller';
import {
  assignDietSchema,
  createDietPlanSchema,
  dietIdParamSchema,
  updateDietPlanSchema,
} from './diets.schema';

const router = Router();

router.use(authenticate);

router.get('/my', authorize(UserRole.MEMBER), DietsController.myDiet);

router.get(
  '/',
  authorize(UserRole.OWNER, UserRole.MANAGER, UserRole.TRAINER),
  DietsController.list
);
router.post(
  '/',
  authorize(UserRole.OWNER, UserRole.TRAINER),
  validate({ body: createDietPlanSchema }),
  DietsController.create
);
router.patch(
  '/:id',
  authorize(UserRole.OWNER, UserRole.TRAINER),
  validate({ params: dietIdParamSchema, body: updateDietPlanSchema }),
  DietsController.update
);
router.post(
  '/assign',
  authorize(UserRole.OWNER, UserRole.TRAINER),
  validate({ body: assignDietSchema }),
  DietsController.assign
);

export const dietsRoutes = router;
