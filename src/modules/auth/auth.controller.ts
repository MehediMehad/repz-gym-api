import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { clearAuthCookies, REFRESH_TOKEN_COOKIE, setAuthCookies } from '../../utils/token';
import { AuthService } from './auth.service';

function getRequestMeta(req: Request) {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

export class AuthController {
  static login = asyncHandler(async (req: Request, res: Response) => {
    const result = await AuthService.login(req.body, getRequestMeta(req));
    setAuthCookies(res, result.accessToken, result.refreshToken);
    return ApiResponse.success(res, { user: result.user }, 'Login successful');
  });

  static refresh = asyncHandler(async (req: Request, res: Response) => {
    const rawRefreshToken =
      typeof req.cookies?.[REFRESH_TOKEN_COOKIE] === 'string'
        ? req.cookies[REFRESH_TOKEN_COOKIE]
        : undefined;

    try {
      const result = await AuthService.refresh(rawRefreshToken, getRequestMeta(req));
      setAuthCookies(res, result.accessToken, result.refreshToken);
      return ApiResponse.success(res, { user: result.user }, 'Session refreshed');
    } catch (err) {
      clearAuthCookies(res);
      throw err;
    }
  });

  static logout = asyncHandler(async (req: Request, res: Response) => {
    const rawRefreshToken =
      typeof req.cookies?.[REFRESH_TOKEN_COOKIE] === 'string'
        ? req.cookies[REFRESH_TOKEN_COOKIE]
        : undefined;

    await AuthService.logout(rawRefreshToken, req.user?.id);
    clearAuthCookies(res);
    return ApiResponse.success(res, null, 'Logged out successfully');
  });

  static logoutAll = asyncHandler(async (req: Request, res: Response) => {
    await AuthService.logoutAll(req.user!.id);
    clearAuthCookies(res);
    return ApiResponse.success(res, null, 'All sessions revoked');
  });

  static me = asyncHandler(async (req: Request, res: Response) => {
    const user = await AuthService.getMe(req.user!.id);
    return ApiResponse.success(res, { user }, 'Authenticated user retrieved');
  });

  static changePassword = asyncHandler(async (req: Request, res: Response) => {
    await AuthService.changePassword(req.user!.id, req.body, getRequestMeta(req));
    clearAuthCookies(res);
    return ApiResponse.success(res, null, 'Password updated. Please log in again.');
  });
}
