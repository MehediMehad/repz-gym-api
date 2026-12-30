import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { ScheduleController } from './schedule.controller';
import {
  bookSessionSchema,
  listSessionsQuerySchema,
  replaceAvailabilitySchema,
  sessionIdParamSchema,
  slotsQuerySchema,
  trainerIdParamSchema,
  updateSessionStatusSchema,
} from './schedule.schema';

const router = Router();

router.use(authenticate);

router.get(
  '/trainers/:trainerId/availability',
  validate({ params: trainerIdParamSchema }),
  ScheduleController.getAvailability
);

router.put(
  '/trainers/:trainerId/availability',
  authorize(UserRole.OWNER, UserRole.TRAINER),
  validate({ params: trainerIdParamSchema, body: replaceAvailabilitySchema }),
  ScheduleController.replaceAvailability
);

router.get(
  '/trainers/:trainerId/slots',
  validate({ params: trainerIdParamSchema, query: slotsQuerySchema }),
  ScheduleController.getSlots
);

router.get(
  '/sessions',
  validate({ query: listSessionsQuerySchema }),
  ScheduleController.listSessions
);

router.post(
  '/sessions',
  authorize(UserRole.OWNER, UserRole.MANAGER, UserRole.MEMBER),
  validate({ body: bookSessionSchema }),
  ScheduleController.bookSession
);

router.patch(
  '/sessions/:id/status',
  validate({ params: sessionIdParamSchema, body: updateSessionStatusSchema }),
  ScheduleController.updateSessionStatus
);

export const scheduleRoutes = router;
