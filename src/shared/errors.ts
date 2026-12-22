export type AppErrorCode =
  | 'network'
  | 'timeout'
  | 'http'
  | 'auth'
  | 'not_found'
  | 'validation'
  | 'userscript_required'
  | 'cancelled'
  | 'unknown';

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status?: number;

  constructor(code: AppErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
  }
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: string }).name;
  return name === 'AbortError' || (error as { code?: string }).code === 'cancelled';
}

export function toErrorMessage(error: unknown, fallback = '发生未知错误'): string {
  if (error instanceof AppError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return fallback;
}

export function createCancelledError(): AppError {
  return new AppError('cancelled', '请求已取消');
}
