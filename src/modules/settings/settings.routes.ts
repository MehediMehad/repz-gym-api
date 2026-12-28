import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { SettingsController } from './settings.controller';
import { updateGymSettingsSchema, updatePaymentSettingsSchema } from './settings.schema';

const router = Router();

router.use(authenticate);

router.get('/gym', authorize(UserRole.OWNER, UserRole.MANAGER), SettingsController.getGym);
router.put(
  '/gym',
  authorize(UserRole.OWNER),
  validate({ body: updateGymSettingsSchema }),
  SettingsController.updateGym
);

router.get('/payment', authorize(UserRole.OWNER, UserRole.MANAGER), SettingsController.getPayment);
router.put(
  '/payment',
  authorize(UserRole.OWNER),
  validate({ body: updatePaymentSettingsSchema }),
  SettingsController.updatePayment
);

export const settingsRoutes = router;
