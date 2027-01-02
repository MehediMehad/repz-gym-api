import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { MembersController } from './members.controller';
import {
  createMemberSchema,
  inactiveMembersListQuerySchema,
  memberIdParamSchema,
  updateMemberSchema,
} from './members.schema';

const router = Router();

router.use(authenticate);

router.get('/', authorize(UserRole.OWNER, UserRole.MANAGER), MembersController.list);
router.get(
  '/inactive',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ query: inactiveMembersListQuerySchema }),
  MembersController.listInactive
);
router.get(
  '/:id',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ params: memberIdParamSchema }),
  MembersController.getById
);
router.post(
  '/',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ body: createMemberSchema }),
  MembersController.create
);
router.patch(
  '/:id',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ params: memberIdParamSchema, body: updateMemberSchema }),
  MembersController.update
);
router.patch(
  '/:id/archive',
  authorize(UserRole.OWNER),
  validate({ params: memberIdParamSchema }),
  MembersController.archive
);
router.post(
  '/:id/portal-access',
  authorize(UserRole.OWNER),
  validate({ params: memberIdParamSchema }),
  MembersController.portalAccess
);
router.post(
  '/:id/regenerate-qr',
  authorize(UserRole.OWNER),
  validate({ params: memberIdParamSchema }),
  MembersController.regenerateQr
);

export const membersRoutes = router;
