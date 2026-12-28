import { Request, Response } from 'express';
import { RequestWithVerifiedProof } from '../../middlewares/upload';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { PublicService } from './public.service';

export class PublicController {
  static getGymInfo = asyncHandler(async (_req: Request, res: Response) => {
    const data = await PublicService.getGymInfo();
    return ApiResponse.success(res, data, 'Public gym info retrieved');
  });

  static getPaymentMethods = asyncHandler(async (_req: Request, res: Response) => {
    const data = await PublicService.getPaymentMethods();
    return ApiResponse.success(res, data, 'Payment methods retrieved');
  });

  static join = asyncHandler(async (req: Request, res: Response) => {
    const proofReq = req as RequestWithVerifiedProof;
    const proofFile =
      req.file && proofReq.verifiedProofMime
        ? { buffer: req.file.buffer, verifiedMime: proofReq.verifiedProofMime }
        : undefined;

    const result = await PublicService.joinMember(req.body, proofFile, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });

    return ApiResponse.success(
      res,
      result,
      'Registration submitted successfully. Pending admin verification.',
      201
    );
  });
}
