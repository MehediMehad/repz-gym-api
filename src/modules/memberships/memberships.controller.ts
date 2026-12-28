import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { MembershipsService } from './memberships.service';

export class MembershipsController {
  static assign = asyncHandler(async (req: Request, res: Response) => {
    const membership = await MembershipsService.assign(req.body, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { membership }, 'Membership assigned', 201);
  });

  static cancel = asyncHandler(async (req: Request, res: Response) => {
    const membership = await MembershipsService.cancel(String(req.params.id), req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { membership }, 'Membership cancelled');
  });
}
