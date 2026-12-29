import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { TrainerPortalService } from './trainer-portal.service';

export class TrainerPortalController {
  static dashboard = asyncHandler(async (req: Request, res: Response) => {
    const data = await TrainerPortalService.getDashboard(req.user!.id);
    return ApiResponse.success(res, data, 'Trainer workspace retrieved');
  });

  static updateNote = asyncHandler(async (req: Request, res: Response) => {
    const data = await TrainerPortalService.updateMemberNote(
      req.user!.id,
      String(req.params.memberId),
      req.body.notes
    );
    return ApiResponse.success(res, { assignment: data }, 'Progress note updated');
  });
}
