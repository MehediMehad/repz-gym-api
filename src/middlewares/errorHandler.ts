import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { ApiResponse } from '../utils/ApiResponse';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { RequestWithId } from './requestLogger';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Response | void {
  if (res.headersSent) {
    return;
  }

  const requestId = (req as RequestWithId).requestId;

  if (err instanceof AppError) {
    return ApiResponse.error(res, err.message, err.statusCode, err.details, requestId);
  }

  if (err instanceof ZodError) {
    return ApiResponse.error(res, 'Validation failed', 400, err.flatten().fieldErrors, requestId);
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return ApiResponse.error(
        res,
        'A record with this unique value already exists.',
        409,
        env.isDevelopment ? err.meta : undefined,
        requestId
      );
    }
    if (err.code === 'P2025') {
      return ApiResponse.error(res, 'Requested record was not found.', 404, undefined, requestId);
    }
  }

  if (err instanceof SyntaxError && 'body' in err) {
    return ApiResponse.error(res, 'Invalid JSON payload.', 400, undefined, requestId);
  }

  const message = err instanceof Error ? err.message : 'Unexpected server error';
  const stack = err instanceof Error ? err.stack : undefined;

  logger.error('Unhandled server error', {
    requestId,
    method: req.method,
    path: req.originalUrl,
    error: message,
    ...(env.isDevelopment && stack ? { stack } : {}),
  });

  return ApiResponse.error(
    res,
    env.isProduction ? 'Internal server error' : message,
    500,
    undefined,
    requestId
  );
}
