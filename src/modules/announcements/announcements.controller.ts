import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { AnnouncementsService } from './announcements.service';

export class AnnouncementsController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const includeInactive = req.query.includeInactive === 'true';
    const items = await AnnouncementsService.list(includeInactive, req.user!.role);
    return ApiResponse.success(res, { items }, 'Announcements retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const announcement = await AnnouncementsService.create(req.body, req.user!);
    return ApiResponse.success(res, { announcement }, 'Announcement created', 201);
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const announcement = await AnnouncementsService.update(
      String(req.params.id),
      req.body,
      req.user!
    );
    return ApiResponse.success(res, { announcement }, 'Announcement updated');
  });

  static remove = asyncHandler(async (req: Request, res: Response) => {
    const data = await AnnouncementsService.remove(String(req.params.id), req.user!);
    return ApiResponse.success(res, data, 'Announcement deleted');
  });
}
