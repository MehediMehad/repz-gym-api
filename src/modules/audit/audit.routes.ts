import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { AuditController } from './audit.controller';

const router = Router();

router.get('/', authenticate, authorize(UserRole.OWNER), AuditController.list);

export const auditRoutes = router;
