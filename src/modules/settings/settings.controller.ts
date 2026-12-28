import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { SettingsService } from './settings.service';

export class SettingsController {
  static getGym = asyncHandler(async (_req: Request, res: Response) => {
    const settings = await SettingsService.getGymSettings();
    return ApiResponse.success(res, { settings }, 'Gym settings retrieved');
  });

  static updateGym = asyncHandler(async (req: Request, res: Response) => {
    const settings = await SettingsService.updateGymSettings(req.body, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { settings }, 'Gym settings updated');
  });

  static getPayment = asyncHandler(async (_req: Request, res: Response) => {
    const settings = await SettingsService.getPaymentSettings();
    return ApiResponse.success(res, { settings }, 'Payment settings retrieved');
  });

  static updatePayment = asyncHandler(async (req: Request, res: Response) => {
    const settings = await SettingsService.updatePaymentSettings(req.body, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { settings }, 'Payment settings updated');
  });
}
