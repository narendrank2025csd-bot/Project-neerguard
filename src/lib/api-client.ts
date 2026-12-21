import type { ApiErrorResponse, ApiSuccessResponse } from '../../shared/api.ts';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    idToken?: string | null;
    signal?: AbortSignal;
  } = {},
): Promise<ApiSuccessResponse<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.idToken) {
    headers.Authorization = `Bearer ${options.idToken}`;
  }

  const response = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');

  if (!response.ok) {
    if (isJson) {
      const errBody = (await response.json()) as ApiErrorResponse;
      throw new ApiClientError(
        response.status,
        errBody.error?.code ?? 'REQUEST_FAILED',
        errBody.error?.message ?? `HTTP ${response.status}`,
        errBody.error?.requestId,
      );
    }
    throw new ApiClientError(response.status, 'REQUEST_FAILED', `HTTP ${response.status}`);
  }

  return (await response.json()) as ApiSuccessResponse<T>;
}
