import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { loginRateLimiter, refreshRateLimiter } from '../../middlewares/rateLimiter';
import { validate } from '../../middlewares/validate';
import { AuthController } from './auth.controller';
import { changePasswordSchema, loginSchema } from './auth.schema';

const router = Router();

router.post('/login', loginRateLimiter, validate({ body: loginSchema }), AuthController.login);
router.post('/refresh', refreshRateLimiter, AuthController.refresh);
router.post('/logout', AuthController.logout);
router.post('/logout-all', authenticate, AuthController.logoutAll);
router.get('/me', authenticate, AuthController.me);
router.patch(
  '/change-password',
  authenticate,
  validate({ body: changePasswordSchema }),
  AuthController.changePassword
);

export const authRoutes = router;
