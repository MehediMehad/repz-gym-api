import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { PaymentsController } from './payments.controller';
import { manualPaymentSchema, paymentIdParamSchema, rejectPaymentSchema } from './payments.schema';

const router = Router();

router.use(authenticate);

router.get('/', authorize(UserRole.OWNER, UserRole.MANAGER), PaymentsController.list);
router.get(
  '/verification-queue',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  PaymentsController.verificationQueue
);
router.get(
  '/:id/proof-url',
  authorize(UserRole.OWNER),
  validate({ params: paymentIdParamSchema }),
  PaymentsController.proofUrl
);
router.get(
  '/:id/receipt',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ params: paymentIdParamSchema }),
  PaymentsController.receipt
);
router.post(
  '/manual',
  authorize(UserRole.OWNER, UserRole.MANAGER),
  validate({ body: manualPaymentSchema }),
  PaymentsController.recordManual
);
router.post(
  '/:id/confirm',
  authorize(UserRole.OWNER),
  validate({ params: paymentIdParamSchema }),
  PaymentsController.confirm
);
router.post(
  '/:id/reject',
  authorize(UserRole.OWNER),
  validate({ params: paymentIdParamSchema, body: rejectPaymentSchema }),
  PaymentsController.reject
);

export const paymentsRoutes = router;
