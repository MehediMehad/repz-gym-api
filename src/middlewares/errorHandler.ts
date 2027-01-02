import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { ApiResponse } from '../utils/ApiResponse';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Response | void {
  if (res.headersSent) {
    return;
  }

  const requestId = req.requestId;

  if (err instanceof AppError) {
    return ApiResponse.error(res, err.message, err.statusCode, err.details, requestId);
  }

  if (err instanceof z.ZodError) {
    return ApiResponse.error(
      res,
      'Validation failed',
      400,
      z.flattenError(err).fieldErrors,
      requestId
    );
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
    if (err.code === 'P2003') {
      return ApiResponse.error(
        res,
        'Operation failed because a related record is missing or still in use.',
        409,
        env.isDevelopment ? err.meta : undefined,
        requestId
      );
    }
    if (err.code === 'P2023') {
      return ApiResponse.error(res, 'Invalid identifier format.', 400, undefined, requestId);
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
