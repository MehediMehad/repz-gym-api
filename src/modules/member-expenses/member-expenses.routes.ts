import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { MemberExpensesController } from './member-expenses.controller';
import {
  createMemberExpenseSchema,
  memberExpenseIdParamSchema,
  updateMemberExpenseSchema,
} from './member-expenses.schema';

const router = Router();

router.use(authenticate, authorize(UserRole.MEMBER));

router.get('/', MemberExpensesController.list);
router.post('/', validate({ body: createMemberExpenseSchema }), MemberExpensesController.create);
router.patch(
  '/:id',
  validate({ params: memberExpenseIdParamSchema, body: updateMemberExpenseSchema }),
  MemberExpensesController.update
);
router.delete(
  '/:id',
  validate({ params: memberExpenseIdParamSchema }),
  MemberExpensesController.remove
);

export const memberExpensesRoutes = router;
