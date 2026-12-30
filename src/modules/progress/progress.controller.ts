import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { ProgressService } from './progress.service';

export class ProgressController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const memberId = typeof req.query.memberId === 'string' ? req.query.memberId : undefined;
    const data = await ProgressService.list(req.user!, memberId);
    return ApiResponse.success(res, data, 'Body progress retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const entry = await ProgressService.create(req.user!, req.body);
    return ApiResponse.success(res, { entry }, 'Body progress recorded', 201);
  });

  static remove = asyncHandler(async (req: Request, res: Response) => {
    const data = await ProgressService.remove(String(req.params.id), req.user!);
    return ApiResponse.success(res, data, 'Progress record deleted');
  });
}
