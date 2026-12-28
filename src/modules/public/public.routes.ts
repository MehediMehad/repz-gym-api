import { Router } from 'express';
import { publicJoinRateLimiter } from '../../middlewares/rateLimiter';
import { uploadOptionalProof } from '../../middlewares/upload';
import { validate } from '../../middlewares/validate';
import { PublicController } from './public.controller';
import { publicJoinSchema } from './public.schema';

const router = Router();

router.get('/gym-info', PublicController.getGymInfo);
router.get('/payment-methods', PublicController.getPaymentMethods);
router.post(
  '/join',
  publicJoinRateLimiter,
  uploadOptionalProof,
  validate({ body: publicJoinSchema }),
  PublicController.join
);

export const publicRoutes = router;
