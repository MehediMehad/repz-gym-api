import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { UsersController } from './users.controller';
import { createUserSchema, updateUserStatusSchema, userIdParamSchema } from './users.schema';

const router = Router();

router.use(authenticate, authorize(UserRole.OWNER));

router.get('/', UsersController.list);
router.post('/', validate({ body: createUserSchema }), UsersController.create);
router.patch(
  '/:id/status',
  validate({ params: userIdParamSchema, body: updateUserStatusSchema }),
  UsersController.updateStatus
);

export const usersRoutes = router;
