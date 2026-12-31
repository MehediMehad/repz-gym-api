import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { TrainerPortalController } from './trainer-portal.controller';
import {
  trainerMemberParamSchema,
  updateMemberNoteSchema,
  updateTrainerSelfProfileSchema,
} from './trainer-portal.schema';

const router = Router();

router.use(authenticate, authorize(UserRole.TRAINER));

router.get('/dashboard', TrainerPortalController.dashboard);
router.patch(
  '/members/:memberId/notes',
  validate({ params: trainerMemberParamSchema, body: updateMemberNoteSchema }),
  TrainerPortalController.updateNote
);

router.patch(
  '/profile',
  validate({ body: updateTrainerSelfProfileSchema }),
  TrainerPortalController.updateProfile
);

export const trainerPortalRoutes = router;
