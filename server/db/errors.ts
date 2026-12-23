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
  if (pgCode === '40001' || pgCode === '40P01') {
    return new DatabaseError('CONFLICT', `${contextMessage}: concurrent update conflict, please retry`, {
      cause: error,
      pgCode,
      constraint,
    });
  }
  if (
    pgCode === 'ECONNREFUSED' ||
    pgCode === 'ECONNRESET' ||
    pgCode === 'ETIMEDOUT' ||
    pgCode === '57P01' ||
    pgCode === '57P03' ||
    pgCode === '08000' ||
    pgCode === '08003' ||
    pgCode === '08006'
  ) {
    return new DatabaseError('CONNECTION_ERROR', `${contextMessage}: database unavailable`, {
      cause: error,
      pgCode,
      constraint,
    });
  }
  if (
    typeof pgErr.message === 'string' &&
    (pgErr.message.includes('audit_logs is append-only') ||
      pgErr.message.includes('complaint_audit_events is append-only') ||
      pgErr.message.includes('infrastructure_status_history is append-only') ||
      pgErr.message.includes('data_import_audit_events is append-only') ||
      pgErr.message.includes('water_resource_publication_history is append-only') ||
      pgErr.message.includes('water_resource_observations measurements are immutable') ||
      pgErr.message.includes('government_source_sync_runs is append-only'))
  ) {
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

function readPgErrorMeta(error: unknown): { code?: string; message: string } {
  const errObj = (typeof error === 'object' && error !== null ? error : {}) as PostgresErrorLike & {
    cause?: unknown;
  };
  const directCode = typeof errObj.code === 'string' ? errObj.code : undefined;
  const directMessage = typeof errObj.message === 'string' ? errObj.message : '';
  if (directCode) {
    return { code: directCode, message: directMessage };
  }
  if (errObj.cause && errObj.cause !== error) {
    const nested = readPgErrorMeta(errObj.cause);
    return { code: nested.code, message: directMessage || nested.message };
  }
  return { code: undefined, message: directMessage };
}

export function isConnectionError(error: unknown): boolean {
  if (error instanceof DatabaseError && error.code === 'CONNECTION_ERROR') {
    return true;
  }
  const { code, message } = readPgErrorMeta(error);
  if (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' ||
    code === '57P03' ||
    code === '08000' ||
    code === '08003' ||
    code === '08006' ||
    code === '53300' ||
    code === '28P01' ||
    code === '28000'
  ) {
    return true;
  }
  return /connection terminated|econnrefused|econnreset|etimedout|database system is shutting down/i.test(
    message,
  );
}

export function isPostgisCapabilityError(error: unknown): boolean {
  const { code, message } = readPgErrorMeta(error);
  if (code === '42883' || code === '58P01') {
    return /st_intersects|st_makeenvelope|st_setsrid|st_geomfromgeojson|postgis|geometry/i.test(
      message,
    );
  }
  if (code === '42703') {
    return /\bgeom\b/i.test(message);
  }
  if (code === '42704') {
    return /geometry|postgis/i.test(message);
  }
  return /could not access file.*postgis|type "geometry" does not exist|function st_/i.test(
    message,
  );
}
