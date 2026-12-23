import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorResponse } from '../../shared/api.ts';
import { DatabaseError } from '../db/errors.ts';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown[];

  constructor(statusCode: number, code: string, message: string, details?: unknown[]) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function apiNotFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, 'NOT_FOUND', `API endpoint ${req.method} ${req.path} not found.`));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response<ApiErrorResponse>,
  _next: NextFunction,
): void {
  const requestId = req.requestId ?? 'unknown';

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        requestId,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload.',
        requestId,
        details: err.issues,
      },
    });
    return;
  }

  if (err instanceof DatabaseError) {
    const statusMap: Record<DatabaseError['code'], number> = {
      UNIQUE_VIOLATION: 409,
      CONFLICT: 409,
      FOREIGN_KEY_VIOLATION: 400,
      CHECK_VIOLATION: 400,
      NOT_NULL_VIOLATION: 400,
      AUDIT_IMMUTABLE: 403,
      CONNECTION_ERROR: 503,
      QUERY_ERROR: 500,
    };
    res.status(statusMap[err.code]).json({
      error: {
        code: err.code,
        message: err.message,
        requestId,
      },
    });
    return;
  }

  // Malformed JSON body error from express.json()
  if (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: string }).type === 'entity.parse.failed'
  ) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.',
        requestId,
      },
    });
    return;
  }

  // Log internally without exposing internal errors, stack traces, or credentials to clients
  console.error(`[${requestId}] Unhandled server error:`, err instanceof Error ? err.message : err);

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred.',
      requestId,
    },
  });
}
