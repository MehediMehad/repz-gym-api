import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { AnalyticsService } from './analytics.service';
import type { AnalyticsOverviewQuery } from './analytics.schema';

export class AnalyticsController {
  static overview = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as AnalyticsOverviewQuery;
    const months = Number(query.months) || 6;
    const data = await AnalyticsService.getOverview(months);
    return ApiResponse.success(res, data, 'Analytics overview fetched successfully.');
  });
}
