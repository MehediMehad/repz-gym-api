import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';

function safeCompare(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Protects internal n8n callback endpoints using x-n8n-secret and timing-safe equality.
 */
export function authenticateN8n(req: Request, _res: Response, next: NextFunction): void {
  if (!env.n8nApiSecret) {
    next(new AppError('Automation secret is not configured on the server.', 503));
    return;
  }

  const provided = req.header('x-n8n-secret');
  if (!provided || !safeCompare(env.n8nApiSecret, provided)) {
    next(AppError.unauthorized('Invalid or missing automation secret.'));
    return;
  }

  next();
}
