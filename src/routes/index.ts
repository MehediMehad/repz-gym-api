import { Router } from 'express';
import { auditRoutes } from '../modules/audit/audit.routes';
import { authRoutes } from '../modules/auth/auth.routes';
import { healthRoutes } from '../modules/health/health.routes';
import { publicRoutes } from '../modules/public/public.routes';
import { settingsRoutes } from '../modules/settings/settings.routes';
import { usersRoutes } from '../modules/users/users.routes';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/public', publicRoutes);
router.use('/settings', settingsRoutes);
router.use('/users', usersRoutes);
router.use('/audit-logs', auditRoutes);

export const apiRoutes = router;
