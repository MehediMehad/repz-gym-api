import { UserRole } from '@prisma/client';
import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { UsersService } from './users.service';

const validRoles = new Set<string>(Object.values(UserRole));

export class UsersController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
    const roleParam = typeof req.query.role === 'string' ? req.query.role.toUpperCase() : undefined;
    const role = roleParam && validRoles.has(roleParam) ? (roleParam as UserRole) : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

    const result = await UsersService.list({
      page,
      limit,
      role,
      search: search || undefined,
    });

    return ApiResponse.success(res, result, 'Users retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const user = await UsersService.create(req.body, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });

    return ApiResponse.success(res, { user }, 'User account created', 201);
  });

  static updateStatus = asyncHandler(async (req: Request, res: Response) => {
    const targetId = String(req.params.id);
    const user = await UsersService.updateStatus(targetId, req.body.isActive, req.user!, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
    });

    return ApiResponse.success(res, { user }, 'User status updated');
  });
}
