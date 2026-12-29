import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { ExpensesController } from './expenses.controller';
import { createExpenseSchema, expenseIdParamSchema, updateExpenseSchema } from './expenses.schema';

const router = Router();

router.use(authenticate);

router.get('/', authorize(UserRole.OWNER, UserRole.MANAGER), ExpensesController.list);
router.post(
  '/',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ body: createExpenseSchema }),
  ExpensesController.create
);
router.patch(
  '/:id',
  authorize(UserRole.OWNER),
  validate({ params: expenseIdParamSchema, body: updateExpenseSchema }),
  ExpensesController.update
);
router.delete(
  '/:id',
  authorize(UserRole.OWNER),
  validate({ params: expenseIdParamSchema }),
  ExpensesController.remove
);

export const expensesRoutes = router;
