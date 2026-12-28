import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { MembersController } from './members.controller';
import { createMemberSchema, memberIdParamSchema, updateMemberSchema } from './members.schema';

const router = Router();

router.use(authenticate);

router.get('/', authorize(UserRole.OWNER, UserRole.MANAGER), MembersController.list);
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

export const membersRoutes = router;
