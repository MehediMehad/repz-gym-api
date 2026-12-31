import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { DietsService } from './diets.service';

export class DietsController {
  static list = asyncHandler(async (_req: Request, res: Response) => {
    const items = await DietsService.list();
    return ApiResponse.success(res, { items }, 'Diet plans retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const plan = await DietsService.create(req.body, req.user!);
    return ApiResponse.success(res, { plan }, 'Diet plan created', 201);
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const plan = await DietsService.update(String(req.params.id), req.body, req.user!);
    return ApiResponse.success(res, { plan }, 'Diet plan updated');
  });

  static assign = asyncHandler(async (req: Request, res: Response) => {
    const assignment = await DietsService.assign(req.body, req.user!);
    return ApiResponse.success(res, { assignment }, 'Diet plan assigned to member', 201);
  });

  static myDiet = asyncHandler(async (req: Request, res: Response) => {
    const diet = await DietsService.getMemberActiveDiet(req.user!.id);
    return ApiResponse.success(res, { diet }, 'Active diet plan retrieved');
  });
}
