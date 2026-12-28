import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { PlansService } from './plans.service';

export class PlansController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const includeInactive = req.query.includeInactive !== 'false';
    const plans = await PlansService.list(includeInactive);
    return ApiResponse.success(res, { plans }, 'Membership plans retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const plan = await PlansService.create(req.body, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { plan }, 'Membership plan created', 201);
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const plan = await PlansService.update(String(req.params.id), req.body, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { plan }, 'Membership plan updated');
  });
}
