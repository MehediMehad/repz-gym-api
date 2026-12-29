import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { WorkoutsService } from './workouts.service';

export class WorkoutsController {
  static list = asyncHandler(async (_req: Request, res: Response) => {
    const items = await WorkoutsService.list();
    return ApiResponse.success(res, { items }, 'Workout plans retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const plan = await WorkoutsService.create(req.body, req.user!);
    return ApiResponse.success(res, { plan }, 'Workout plan created', 201);
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const plan = await WorkoutsService.update(String(req.params.id), req.body, req.user!);
    return ApiResponse.success(res, { plan }, 'Workout plan updated');
  });

  static assign = asyncHandler(async (req: Request, res: Response) => {
    const assignment = await WorkoutsService.assign(req.body, req.user!);
    return ApiResponse.success(res, { assignment }, 'Workout plan assigned to member', 201);
  });
}
