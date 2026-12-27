import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { HealthService } from './health.service';

export class HealthController {
  static checkServer = asyncHandler(async (_req: Request, res: Response) => {
    const status = HealthService.getServerHealth();
    return ApiResponse.success(res, status, 'Repz Gym API is running');
  });

  static checkDatabase = asyncHandler(async (_req: Request, res: Response) => {
    const dbStatus = await HealthService.getDatabaseHealth();
    const statusCode = dbStatus.connected ? 200 : 503;
    const message = dbStatus.connected
      ? 'Database connection is healthy'
      : dbStatus.configured
        ? 'Database connection failed'
        : 'Database URL is not configured';

    return res.status(statusCode).json({
      success: dbStatus.connected,
      message,
      data: dbStatus,
      timestamp: new Date().toISOString(),
    });
  });
}
