import { sleep } from '@/lib/utils';
import { DriveError } from './types';

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  onRetry?: (attempt: number, error: unknown, delayMs: number) => void;
}

function retryAfterFrom(error: unknown): number | null {
  if (error instanceof DriveError && typeof error.retryAfterMs === 'number') {
    return error.retryAfterMs;
  }
  return null;
}

export function isRetryable(error: unknown): boolean {
  if (error instanceof DriveError) return error.retryable;
  if (error instanceof TypeError) return true; // network failure
  if (error instanceof DOMException && error.name === 'AbortError') return false;
  return false;
}

/**
 * Exponential backoff with full jitter. Google Drive quota errors come back as
 * 403 rateLimitExceeded / userRateLimitExceeded, or 429 with Retry-After.
 */
export async function withRetry<T>(
  task: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const attempts = options.attempts ?? 5;
  const baseDelay = options.baseDelayMs ?? 800;
  const maxDelay = options.maxDelayMs ?? 30_000;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await task(attempt);
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === attempts) throw error;
      const serverDelay = retryAfterFrom(error);
      const exponential = Math.min(maxDelay, baseDelay * 2 ** (attempt - 1));
      const delay = serverDelay ?? Math.floor(Math.random() * exponential);
      options.onRetry?.(attempt, error, delay);
      await sleep(delay);
      if (options.signal?.aborted) throw error;
    }
  }
  throw lastError;
}
