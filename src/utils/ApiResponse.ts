import { Response } from 'express';

interface SuccessPayload<T> {
  success: true;
  message: string;
  data: T;
  timestamp: string;
}

interface ErrorPayload {
  success: false;
  message: string;
  errors?: unknown;
  requestId?: string;
  timestamp: string;
}

export class ApiResponse {
  static success<T>(
    res: Response,
    data: T,
    message = 'OK',
    statusCode = 200
  ): Response<SuccessPayload<T>> {
    return res.status(statusCode).json({
      success: true,
      message,
      data,
      timestamp: new Date().toISOString(),
    });
  }

  static error(
    res: Response,
    message: string,
    statusCode = 500,
    errors?: unknown,
    requestId?: string
  ): Response<ErrorPayload> {
    const body: ErrorPayload = {
      success: false,
      message,
      timestamp: new Date().toISOString(),
    };

    if (errors !== undefined) {
      body.errors = errors;
    }

    if (requestId) {
      body.requestId = requestId;
    }

    return res.status(statusCode).json(body);
  }
}
