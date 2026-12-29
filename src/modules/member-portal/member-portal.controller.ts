import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { MemberPortalService } from './member-portal.service';

export class MemberPortalController {
  static dashboard = asyncHandler(async (req: Request, res: Response) => {
    const data = await MemberPortalService.getDashboard(req.user!.id);
    return ApiResponse.success(res, data, 'Member dashboard retrieved');
  });

  static payments = asyncHandler(async (req: Request, res: Response) => {
    const items = await MemberPortalService.getPayments(req.user!.id);
    return ApiResponse.success(res, { items }, 'Member payments retrieved');
  });

  static receipt = asyncHandler(async (req: Request, res: Response) => {
    const data = await MemberPortalService.getOwnReceipt(req.user!.id, String(req.params.id));
    return ApiResponse.success(res, data, 'Receipt retrieved');
  });

  static renew = asyncHandler(async (req: Request, res: Response) => {
    const data = await MemberPortalService.submitRenewal(req.user!.id, req.body);
    return ApiResponse.success(
      res,
      data,
      'Renewal payment submitted and awaiting admin verification.',
      201
    );
  });

  static attendance = asyncHandler(async (req: Request, res: Response) => {
    const items = await MemberPortalService.getAttendance(req.user!.id);
    return ApiResponse.success(res, { items }, 'Attendance history retrieved');
  });

  static workout = asyncHandler(async (req: Request, res: Response) => {
    const workout = await MemberPortalService.getWorkout(req.user!.id);
    return ApiResponse.success(res, { workout }, 'Active workout plan retrieved');
  });

  static updateProfile = asyncHandler(async (req: Request, res: Response) => {
    const member = await MemberPortalService.updateProfile(req.user!.id, req.body);
    return ApiResponse.success(res, { member }, 'Profile updated');
  });
}
