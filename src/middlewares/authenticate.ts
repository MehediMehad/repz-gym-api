import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { ACCESS_TOKEN_COOKIE, verifyAccessToken } from '../utils/token';

function extractAccessToken(req: Request): string | null {
  // Primary: HttpOnly cookie
  const cookieToken = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  // Secondary (optional for API clients/tests): Bearer header
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const headerToken = authHeader.slice(7).trim();
    if (headerToken.length > 0) {
      return headerToken;
    }
  }

  return null;
}

export const authenticate = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const token = extractAccessToken(req);
    if (!token) {
      throw AppError.unauthorized('Authentication required.');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw AppError.unauthorized('Invalid or expired session token.');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
      },
    });

    if (!user) {
      throw AppError.unauthorized('Account no longer exists.');
    }

    if (!user.isActive) {
      throw AppError.forbidden('Your account has been deactivated. Contact Repz Gym admin.');
    }

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    };

    next();
  }
);
