import { MemberStatus } from '@prisma/client';
import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import type { InactiveMembersListQuery } from './members.schema';
import { MembersService } from './members.service';

const validStatuses = new Set<string>(Object.values(MemberStatus));

export class MembersController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const statusRaw =
      typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
    const status =
      statusRaw && validStatuses.has(statusRaw) ? (statusRaw as MemberStatus) : undefined;

    const result = await MembersService.list({
      page,
      limit,
      search: search || undefined,
      status,
    });

    return ApiResponse.success(res, result, 'Members retrieved');
  });

  static listInactive = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as InactiveMembersListQuery;
    const result = await MembersService.listInactive(query);
    return ApiResponse.success(res, result, 'Inactive members retrieved');
  });

  static getById = asyncHandler(async (req: Request, res: Response) => {
    const member = await MembersService.getById(String(req.params.id));
    return ApiResponse.success(res, { member }, 'Member profile retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const member = await MembersService.create(req.body, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { member }, 'Member created', 201);
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const member = await MembersService.update(String(req.params.id), req.body, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { member }, 'Member updated');
  });

  static archive = asyncHandler(async (req: Request, res: Response) => {
    const member = await MembersService.archive(String(req.params.id), req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, { member }, 'Member archived');
  });

  static portalAccess = asyncHandler(async (req: Request, res: Response) => {
    const credentials = await MembersService.provisionPortalAccess(
      String(req.params.id),
      req.user!,
      {
        ipAddress: req.ip ?? null,
        userAgent: req.header('user-agent') ?? null,
      }
    );
    return ApiResponse.success(res, credentials, 'Member portal credentials generated');
  });

  static regenerateQr = asyncHandler(async (req: Request, res: Response) => {
    const data = await MembersService.regenerateQrToken(String(req.params.id), req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });
    return ApiResponse.success(res, data, 'QR pass regenerated');
  });
}
