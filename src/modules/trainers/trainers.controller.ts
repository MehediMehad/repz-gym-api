import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { TrainersService } from './trainers.service';

export class TrainersController {
  static list = asyncHandler(async (_req: Request, res: Response) => {
    const items = await TrainersService.list();
    return ApiResponse.success(res, { items }, 'Trainers retrieved');
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const trainer = await TrainersService.update(String(req.params.id), req.body, req.user!);
    return ApiResponse.success(res, { trainer }, 'Trainer profile updated');
  });

  static assignMember = asyncHandler(async (req: Request, res: Response) => {
    const member = await TrainersService.assignMember(req.body, req.user!);
    return ApiResponse.success(res, { member }, 'Member trainer updated');
  });
}
