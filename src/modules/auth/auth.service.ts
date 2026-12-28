import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { hashPassword, verifyPassword } from '../../utils/password';
import {
  generateRefreshToken,
  getRefreshExpiryDate,
  hashRefreshToken,
  signAccessToken,
} from '../../utils/token';
import { AuditService } from '../audit/audit.service';
import type { ChangePasswordInput, LoginInput } from './auth.schema';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

const safeUserSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

export class AuthService {
  static async login(input: LoginInput, meta: RequestMeta) {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
      select: {
        ...safeUserSelect,
        passwordHash: true,
        failedLoginAttempts: true,
        lockedUntil: true,
      },
    });

    if (!user) {
      throw AppError.unauthorized('Invalid email or password.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppError(
        'Account is temporarily locked due to multiple failed attempts. Try again later.',
        423
      );
    }

    const passwordMatches = await verifyPassword(input.password, user.passwordHash);
    if (!passwordMatches) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;

      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000) : null,
        },
      });

      await AuditService.record({
        actorUserId: user.id,
        actorRole: user.role,
        action: shouldLock ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      throw AppError.unauthorized('Invalid email or password.');
    }

    if (!user.isActive) {
      throw AppError.forbidden('Your account has been deactivated. Contact Repz Gym admin.');
    }

    const rawRefreshToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const accessToken = signAccessToken(user.id, user.role);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
        },
      }),
      prisma.refreshSession.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: getRefreshExpiryDate(),
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
        },
      }),
    ]);

    await AuditService.record({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isActive: user.isActive,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      },
    };
  }

  static async refresh(rawRefreshToken: string | undefined, meta: RequestMeta) {
    if (!rawRefreshToken) {
      throw AppError.unauthorized('Refresh session not found. Please log in again.');
    }

    const tokenHash = hashRefreshToken(rawRefreshToken);
    const existing = await prisma.refreshSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: safeUserSelect,
        },
      },
    });

    if (!existing) {
      throw AppError.unauthorized('Invalid session. Please log in again.');
    }

    // Reuse detection: if a revoked token is presented again, revoke all active sessions.
    if (existing.revokedAt) {
      await prisma.refreshSession.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await AuditService.record({
        actorUserId: existing.userId,
        actorRole: existing.user.role,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        entityType: 'RefreshSession',
        entityId: existing.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      throw AppError.unauthorized('Session compromised. Please log in again.');
    }

    if (existing.expiresAt <= new Date()) {
      throw AppError.unauthorized('Session expired. Please log in again.');
    }

    if (!existing.user.isActive) {
      throw AppError.forbidden('Your account has been deactivated.');
    }

    const nextRawRefreshToken = generateRefreshToken();
    const nextTokenHash = hashRefreshToken(nextRawRefreshToken);
    const nextAccessToken = signAccessToken(existing.user.id, existing.user.role);

    await prisma.$transaction(async (tx) => {
      const created = await tx.refreshSession.create({
        data: {
          userId: existing.userId,
          tokenHash: nextTokenHash,
          expiresAt: getRefreshExpiryDate(),
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
        },
      });

      await tx.refreshSession.update({
        where: { id: existing.id },
        data: {
          revokedAt: new Date(),
          replacedBy: created.id,
        },
      });
    });

    return {
      accessToken: nextAccessToken,
      refreshToken: nextRawRefreshToken,
      user: existing.user,
    };
  }

  static async logout(rawRefreshToken: string | undefined, actorUserId?: string) {
    if (rawRefreshToken) {
      const tokenHash = hashRefreshToken(rawRefreshToken);
      await prisma.refreshSession.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    if (actorUserId) {
      await AuditService.record({
        actorUserId,
        action: 'AUTH_LOGOUT',
        entityType: 'User',
        entityId: actorUserId,
      });
    }
  }

  static async logoutAll(userId: string) {
    await prisma.refreshSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await AuditService.record({
      actorUserId: userId,
      action: 'AUTH_LOGOUT_ALL',
      entityType: 'User',
      entityId: userId,
    });
  }

  static async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: safeUserSelect,
    });

    if (!user) {
      throw AppError.notFound('User not found.');
    }

    return user;
  }

  static async changePassword(userId: string, input: ChangePasswordInput, meta: RequestMeta) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, passwordHash: true },
    });

    if (!user) {
      throw AppError.notFound('User not found.');
    }

    const matches = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!matches) {
      throw AppError.badRequest('Current password is incorrect.');
    }

    const newHash = await hashPassword(input.newPassword);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { passwordHash: newHash },
      }),
      prisma.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await AuditService.record({
      actorUserId: userId,
      actorRole: user.role,
      action: 'AUTH_PASSWORD_CHANGED',
      entityType: 'User',
      entityId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }
}
