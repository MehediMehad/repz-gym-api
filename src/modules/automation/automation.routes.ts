import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { validate } from '../../middlewares/validate';
import { AutomationController } from './automation.controller';
import {
  checkDedupeQuerySchema,
  duePaymentsQuerySchema,
  expiringMembersQuerySchema,
  inactiveMembersQuerySchema,
  listAutomationLogsQuerySchema,
  saveAutomationLogsSchema,
} from './automation.schema';
import { authenticateN8n } from './n8n.middleware';

const router = Router();

// Internal n8n callback endpoints (protected by x-n8n-secret)
router.get(
  '/logs/check',
  authenticateN8n,
  validate({ query: checkDedupeQuerySchema }),
  AutomationController.checkDedupe
);
router.post(
  '/logs',
  authenticateN8n,
  validate({ body: saveAutomationLogsSchema }),
  AutomationController.saveLogs
);
router.get(
  '/expiring-members',
  authenticateN8n,
  validate({ query: expiringMembersQuerySchema }),
  AutomationController.expiringMembers
);
router.get(
  '/due-payments',
  authenticateN8n,
  validate({ query: duePaymentsQuerySchema }),
  AutomationController.duePayments
);
router.get(
  '/inactive-members',
  authenticateN8n,
  validate({ query: inactiveMembersQuerySchema }),
  AutomationController.inactiveMembers
);

// Owner-only dashboard log viewer
router.get(
  '/logs',
  authenticate,
  authorize(UserRole.OWNER),
  validate({ query: listAutomationLogsQuerySchema }),
  AutomationController.listLogs
);

export const automationRoutes = router;
