/**
 * Database error classification wrapper.
 * Ensures PostgreSQL table names, constraint SQL, or connection credentials
 * never leak to HTTP clients while preserving the original error via `cause`.
 */

export type DatabaseErrorCode =
  | 'UNIQUE_VIOLATION'
  | 'FOREIGN_KEY_VIOLATION'
  | 'CHECK_VIOLATION'
  | 'NOT_NULL_VIOLATION'
  | 'CONFLICT'
  | 'AUDIT_IMMUTABLE'
  | 'CONNECTION_ERROR'
  | 'QUERY_ERROR';

interface PostgresErrorLike {
  code?: string;
  constraint?: string;
  message?: string;
}

export class DatabaseError extends Error {
  public readonly code: DatabaseErrorCode;
  public readonly pgCode?: string;
  public readonly constraint?: string;

  constructor(
    code: DatabaseErrorCode,
    message: string,
    options?: { cause?: unknown; pgCode?: string; constraint?: string },
  ) {
    super(message, { cause: options?.cause });
    this.name = 'DatabaseError';
    this.code = code;
    this.pgCode = options?.pgCode;
    this.constraint = options?.constraint;
  }
}

export function wrapDatabaseError(error: unknown, contextMessage: string): DatabaseError {
  if (error instanceof DatabaseError) {
    return error;
  }

  const pgErr = (typeof error === 'object' && error !== null ? error : {}) as PostgresErrorLike;
  const pgCode = typeof pgErr.code === 'string' ? pgErr.code : undefined;
  const constraint = typeof pgErr.constraint === 'string' ? pgErr.constraint : undefined;

  if (pgCode === '23505') {
    return new DatabaseError('UNIQUE_VIOLATION', `${contextMessage}: duplicate record`, {
      cause: error,
      pgCode,
      constraint,
    });
  }
  if (pgCode === '23503') {
    return new DatabaseError('FOREIGN_KEY_VIOLATION', `${contextMessage}: invalid reference`, {
      cause: error,
      pgCode,
      constraint,
    });
  }
  if (pgCode === '23514') {
    return new DatabaseError('CHECK_VIOLATION', `${contextMessage}: constraint violation`, {
      cause: error,
      pgCode,
      constraint,
    });
  }
  if (pgCode === '23502') {
    return new DatabaseError('NOT_NULL_VIOLATION', `${contextMessage}: missing required value`, {
      cause: error,
      pgCode,
      constraint,
    });
  }
  if (pgCode === 'ECONNREFUSED' || pgCode === '57P01' || pgCode === '08006') {
    return new DatabaseError('CONNECTION_ERROR', `${contextMessage}: database unavailable`, {
      cause: error,
      pgCode,
      constraint,
    });
  }
  if (typeof pgErr.message === 'string' && pgErr.message.includes('audit_logs is append-only')) {
    return new DatabaseError('AUDIT_IMMUTABLE', 'Audit logs are immutable and cannot be modified', {
      cause: error,
      pgCode,
      constraint,
    });
  }

  return new DatabaseError('QUERY_ERROR', `${contextMessage}: database operation failed`, {
    cause: error,
    pgCode,
    constraint,
  });
}
