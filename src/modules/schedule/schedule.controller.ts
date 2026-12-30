import { SessionStatus } from '@prisma/client';
import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { ScheduleService } from './schedule.service';

const validStatuses = new Set<string>(Object.values(SessionStatus));

export class ScheduleController {
  static getAvailability = asyncHandler(async (req: Request, res: Response) => {
    const data = await ScheduleService.getAvailability(String(req.params.trainerId), req.user!);
    return ApiResponse.success(res, data, 'Trainer availability retrieved');
  });

  static replaceAvailability = asyncHandler(async (req: Request, res: Response) => {
    const data = await ScheduleService.replaceAvailability(
      String(req.params.trainerId),
      req.body,
      req.user!
    );
    return ApiResponse.success(res, data, 'Trainer schedule updated');
  });

  static getSlots = asyncHandler(async (req: Request, res: Response) => {
    const data = await ScheduleService.getSlotsForDate(
      String(req.params.trainerId),
      String(req.query.date),
      req.user!
    );
    return ApiResponse.success(res, data, 'Available slots retrieved');
  });

  static listSessions = asyncHandler(async (req: Request, res: Response) => {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const rawStatus =
      typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
    const status =
      rawStatus && validStatuses.has(rawStatus) ? (rawStatus as SessionStatus) : undefined;
    const trainerId = typeof req.query.trainerId === 'string' ? req.query.trainerId : undefined;

    const items = await ScheduleService.listSessions({ date, status, trainerId }, req.user!);
    return ApiResponse.success(res, { items }, 'Training sessions retrieved');
  });

  static bookSession = asyncHandler(async (req: Request, res: Response) => {
    const session = await ScheduleService.bookSession(req.body, req.user!);
    return ApiResponse.success(res, { session }, 'Training session booked', 201);
  });

  static updateSessionStatus = asyncHandler(async (req: Request, res: Response) => {
    const session = await ScheduleService.updateSessionStatus(
      String(req.params.id),
      req.body,
      req.user!
    );
    return ApiResponse.success(res, { session }, 'Session status updated');
  });
}
