import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { attendanceScanRateLimiter } from '../../middlewares/rateLimiter';
import { validate } from '../../middlewares/validate';
import { AttendanceController } from './attendance.controller';
import { manualAttendanceSchema, scanQrSchema } from './attendance.schema';

const router = Router();

router.use(authenticate, authorize(UserRole.OWNER, UserRole.MANAGER));

router.get('/', AttendanceController.list);
router.post(
  '/scan',
  attendanceScanRateLimiter,
  validate({ body: scanQrSchema }),
  AttendanceController.scan
);
router.post('/manual', validate({ body: manualAttendanceSchema }), AttendanceController.manual);

export const attendanceRoutes = router;
