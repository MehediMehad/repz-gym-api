import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { AttendanceService } from './attendance.service';

export class AttendanceController {
  static scan = asyncHandler(async (req: Request, res: Response) => {
    const result = await AttendanceService.scanByQr(req.body.qrToken, req.user!);
    const message =
      result.outcome === 'CHECKED_IN'
        ? `${result.member.fullName} checked in.`
        : result.outcome === 'CHECKED_OUT'
          ? `${result.member.fullName} checked out.`
          : `${result.member.fullName} already completed check-in and check-out today.`;
    return ApiResponse.success(res, result, message);
  });

  static manual = asyncHandler(async (req: Request, res: Response) => {
    const result = await AttendanceService.manualCheckIn(
      req.body.identifier,
      req.user!,
      req.body.note
    );
    const message =
      result.outcome === 'CHECKED_IN'
        ? `${result.member.fullName} checked in manually.`
        : result.outcome === 'CHECKED_OUT'
          ? `${result.member.fullName} checked out manually.`
          : `${result.member.fullName} already completed check-in and check-out today.`;
    return ApiResponse.success(res, result, message);
  });

  static list = asyncHandler(async (req: Request, res: Response) => {
    const dateParam = typeof req.query.date === 'string' ? req.query.date : undefined;
    const data = await AttendanceService.listByDate(dateParam);
    return ApiResponse.success(res, data, 'Attendance records retrieved');
  });
}
