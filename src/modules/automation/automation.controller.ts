import type { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import type {
  DuePaymentsQuery,
  InactiveMembersQuery,
  ListAutomationLogsQuery,
  SaveAutomationLogsInput,
} from './automation.schema';
import { AutomationService } from './automation.service';

export class AutomationController {
  static checkDedupe = asyncHandler(async (req: Request, res: Response) => {
    const dedupeKey = String(req.query.dedupeKey ?? '').trim();
    const data = await AutomationService.checkDedupe(dedupeKey);
    ApiResponse.success(res, data, 'Dedupe check completed.');
  });

  static saveLogs = asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as SaveAutomationLogsInput;
    const data = await AutomationService.saveLogs(body);
    ApiResponse.success(res, data, 'Automation log saved.', 201);
  });

  static listLogs = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as ListAutomationLogsQuery;
    const data = await AutomationService.listLogs(query);
    ApiResponse.success(res, data, 'Automation logs fetched.');
  });

  static expiringMembers = asyncHandler(async (req: Request, res: Response) => {
    const offsets = typeof req.query.offsets === 'string' ? req.query.offsets : undefined;
    const data = await AutomationService.getExpiringMembers(offsets);
    ApiResponse.success(res, data, 'Expiring memberships fetched.');
  });

  static duePayments = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as DuePaymentsQuery;
    const data = await AutomationService.getDuePayments(query);
    ApiResponse.success(res, data, 'Due and pending payment reminders fetched.');
  });

  static inactiveMembers = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as InactiveMembersQuery;
    const data = await AutomationService.getInactiveMembers(query);
    ApiResponse.success(res, data, 'Inactive members fetched.');
  });
}
