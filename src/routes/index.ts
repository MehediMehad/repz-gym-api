import { Router } from 'express';
import { attendanceRoutes } from '../modules/attendance/attendance.routes';
import { auditRoutes } from '../modules/audit/audit.routes';
import { authRoutes } from '../modules/auth/auth.routes';
import { healthRoutes } from '../modules/health/health.routes';
import { memberPortalRoutes } from '../modules/member-portal/member-portal.routes';
import { membersRoutes } from '../modules/members/members.routes';
import { membershipsRoutes } from '../modules/memberships/memberships.routes';
import { paymentsRoutes } from '../modules/payments/payments.routes';
import { plansRoutes } from '../modules/plans/plans.routes';
import { publicRoutes } from '../modules/public/public.routes';
import { settingsRoutes } from '../modules/settings/settings.routes';
import { usersRoutes } from '../modules/users/users.routes';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/public', publicRoutes);
router.use('/settings', settingsRoutes);
router.use('/users', usersRoutes);
router.use('/plans', plansRoutes);
router.use('/members', membersRoutes);
router.use('/memberships', membershipsRoutes);
router.use('/payments', paymentsRoutes);
router.use('/attendance', attendanceRoutes);
router.use('/member', memberPortalRoutes);
router.use('/audit-logs', auditRoutes);

export const apiRoutes = router;
