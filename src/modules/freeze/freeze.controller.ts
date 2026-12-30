import { FreezeStatus } from '@prisma/client';
import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { FreezeService } from './freeze.service';

const validStatuses = new Set<string>(Object.values(FreezeStatus));

export class FreezeController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const raw = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
    const status = raw && validStatuses.has(raw) ? (raw as FreezeStatus) : undefined;
    const items = await FreezeService.list(req.user!, status);
    return ApiResponse.success(res, { items }, 'Freeze requests retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const request = await FreezeService.create(req.user!, req.body);
    return ApiResponse.success(res, { request }, 'Freeze request submitted', 201);
  });

  static review = asyncHandler(async (req: Request, res: Response) => {
    const request = await FreezeService.review(String(req.params.id), req.body, req.user!);
    return ApiResponse.success(res, { request }, 'Freeze request reviewed');
  });
}
