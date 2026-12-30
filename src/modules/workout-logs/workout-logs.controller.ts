import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { WorkoutLogsService } from './workout-logs.service';

export class WorkoutLogsController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const memberId = typeof req.query.memberId === 'string' ? req.query.memberId : undefined;
    const data = await WorkoutLogsService.list(req.user!, date, memberId);
    return ApiResponse.success(res, data, 'Workout logs retrieved');
  });

  static upsert = asyncHandler(async (req: Request, res: Response) => {
    const log = await WorkoutLogsService.upsert(req.user!, req.body);
    return ApiResponse.success(res, { log }, 'Workout log saved');
  });

  static remove = asyncHandler(async (req: Request, res: Response) => {
    const data = await WorkoutLogsService.remove(String(req.params.id), req.user!);
    return ApiResponse.success(res, data, 'Workout log deleted');
  });
}
