import { PaymentMethod, VerificationStatus } from '@prisma/client';
import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { PaymentsService } from './payments.service';

const validStatuses = new Set<string>(Object.values(VerificationStatus));
const validMethods = new Set<string>(Object.values(PaymentMethod));

export class PaymentsController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const statusRaw =
      typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
    const methodRaw =
      typeof req.query.method === 'string' ? req.query.method.toUpperCase() : undefined;

    const result = await PaymentsService.list({
      page,
      limit,
      status:
        statusRaw && validStatuses.has(statusRaw) ? (statusRaw as VerificationStatus) : undefined,
      method: methodRaw && validMethods.has(methodRaw) ? (methodRaw as PaymentMethod) : undefined,
      search: search || undefined,
    });

    return ApiResponse.success(res, result, 'Payments retrieved');
  });

  static verificationQueue = asyncHandler(async (_req: Request, res: Response) => {
    const items = await PaymentsService.verificationQueue();
    return ApiResponse.success(res, { items }, 'Verification queue retrieved');
  });

  static proofUrl = asyncHandler(async (req: Request, res: Response) => {
    const data = await PaymentsService.getProofSignedUrl(String(req.params.id));
    return ApiResponse.success(res, data, 'Signed proof URL created');
  });

  static recordManual = asyncHandler(async (req: Request, res: Response) => {
    const payment = await PaymentsService.recordManual(req.body, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { payment }, 'Payment recorded as pending verification', 201);
  });

  static confirm = asyncHandler(async (req: Request, res: Response) => {
    const payment = await PaymentsService.confirm(String(req.params.id), req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { payment }, 'Payment confirmed and membership activated');
  });

  static reject = asyncHandler(async (req: Request, res: Response) => {
    const payment = await PaymentsService.reject(
      String(req.params.id),
      req.body.reason,
      req.user!,
      {
        ipAddress: req.ip ?? null,
        userAgent: req.header('user-agent') ?? null,
      }
    );
    return ApiResponse.success(res, { payment }, 'Payment rejected');
  });

  static receipt = asyncHandler(async (req: Request, res: Response) => {
    const data = await PaymentsService.getReceipt(String(req.params.id));
    return ApiResponse.success(res, data, 'Receipt retrieved');
  });
}
