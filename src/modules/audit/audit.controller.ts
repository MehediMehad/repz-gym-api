import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { AuditService } from './audit.service';

export class AuditController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
    const action = typeof req.query.action === 'string' ? req.query.action.trim() : undefined;

    const result = await AuditService.list({ page, limit, action: action || undefined });
    return ApiResponse.success(res, result, 'Audit logs retrieved');
  });
}
