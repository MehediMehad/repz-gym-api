import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { AttendanceService } from './attendance.service';

function buildAttendanceMessage(result: {
  outcome: 'CHECKED_IN' | 'ALREADY_CHECKED_IN' | 'CHECKED_OUT' | 'ALREADY_COMPLETED';
  retryAfterMinutes: number | null;
  member: { fullName: string };
}): string {
  switch (result.outcome) {
    case 'CHECKED_IN':
      return `${result.member.fullName} checked in successfully.`;
    case 'ALREADY_CHECKED_IN':
      return `${result.member.fullName} is already checked in. Check-out opens in ${result.retryAfterMinutes ?? 1} min.`;
    case 'CHECKED_OUT':
      return `${result.member.fullName} checked out successfully.`;
    case 'ALREADY_COMPLETED':
      return `${result.member.fullName} already completed check-in and check-out today.`;
  }
}

export class AttendanceController {
  static scan = asyncHandler(async (req: Request, res: Response) => {
    const result = await AttendanceService.scanByQr(req.body.qrToken, req.user!);
    return ApiResponse.success(res, result, buildAttendanceMessage(result));
  });

  static manual = asyncHandler(async (req: Request, res: Response) => {
    const result = await AttendanceService.manualCheckIn(
      req.body.identifier,
      req.user!,
      req.body.note
    );
    return ApiResponse.success(res, result, buildAttendanceMessage(result));
  });

  static list = asyncHandler(async (req: Request, res: Response) => {
    const dateParam = typeof req.query.date === 'string' ? req.query.date : undefined;
    const searchParam = typeof req.query.search === 'string' ? req.query.search : undefined;
    const data = await AttendanceService.listByDate(dateParam, searchParam);
    return ApiResponse.success(res, data, 'Attendance records retrieved');
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const record = await AttendanceService.updateRecord(
      String(req.params.id),
      req.body,
      req.user!
    );
    return ApiResponse.success(res, { record }, 'Attendance record updated');
  });
}
