import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { AnnouncementsController } from './announcements.controller';
import {
  announcementIdParamSchema,
  createAnnouncementSchema,
  updateAnnouncementSchema,
} from './announcements.schema';

const router = Router();

router.use(authenticate);

router.get('/', AnnouncementsController.list);
router.post(
  '/',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ body: createAnnouncementSchema }),
  AnnouncementsController.create
);
router.patch(
  '/:id',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ params: announcementIdParamSchema, body: updateAnnouncementSchema }),
  AnnouncementsController.update
);
router.delete(
  '/:id',
  authorize(UserRole.OWNER),
  validate({ params: announcementIdParamSchema }),
  AnnouncementsController.remove
);

export const announcementsRoutes = router;
