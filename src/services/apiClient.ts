/**
 * Resilient API client implementing frontend-api-integration-patterns:
 * - Normalized ApiError with status & code classification
 * - Safe 204 / empty-body handling
 * - Explicit AbortController cancellation passthrough
 * - Retry with exponential backoff + jitter ONLY for replay-safe operations
 *   and transient network/5xx errors (never blindly retrying 4xx or POSTs)
 * - In-flight request deduplication
 */

export type ApiErrorCode = 'NETWORK_ERROR' | 'HTTP_ERROR' | 'TIMEOUT' | 'INVALID_RESPONSE';

export class ApiError extends Error {
  readonly status: number | null;
  readonly code: ApiErrorCode;
  readonly payload: unknown;

  constructor(message: string, code: ApiErrorCode, status: number | null = null, payload: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.payload = payload;
  }
}

export interface ApiClientOptions extends RequestInit {
  timeoutMs?: number;
}

export async function apiClient<T>(url: string, options: ApiClientOptions = {}): Promise<T> {
  const { timeoutMs = 10_000, signal: externalSignal, headers, ...rest } = options;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(url, {
      ...rest,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    });

    if (!res.ok) {
      let payload: unknown = null;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }
      const message =
        payload && typeof payload === 'object' && 'message' in payload && typeof (payload as { message?: unknown }).message === 'string'
          ? (payload as { message: string }).message
          : 'تعذّر إكمال الطلب. حاول مرة أخرى.';
      throw new ApiError(message, 'HTTP_ERROR', res.status, payload);
    }

    if (res.status === 204) return null as T;

    const text = await res.text();
    if (!text) return null as T;
    try {
      return JSON.parse(text) as T;
    } catch (err) {
      throw new ApiError('استجابة الخادم غير صالحة.', 'INVALID_RESPONSE', res.status, err);
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      if (timedOut) throw new ApiError('انتهت مهلة الاتصال بالخادم.', 'TIMEOUT');
      throw err;
    }
    throw new ApiError('لا يوجد اتصال بالإنترنت حاليًا.', 'NETWORK_ERROR', null, err);
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface BackoffOptions {
  retries?: number;
  baseDelayMs?: number;
  replaySafe?: boolean;
  jitter?: boolean;
}

export async function fetchWithBackoff<T>(
  fn: () => Promise<T>,
  options: BackoffOptions = {},
): Promise<T> {
  const { retries = 2, baseDelayMs = 300, replaySafe = false, jitter = true } = options;

  try {
    return await fn();
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const isRetryableError =
      err instanceof ApiError &&
      (err.code === 'NETWORK_ERROR' ||
        err.code === 'TIMEOUT' ||
        (err.code === 'HTTP_ERROR' && err.status !== null && err.status >= 500));

    if (!replaySafe || isAbort || retries <= 0 || !isRetryableError) {
      throw err;
    }

    const jitterMs = jitter ? Math.random() * 100 : 0;
    await sleep(baseDelayMs + jitterMs);

    return fetchWithBackoff(fn, {
      retries: retries - 1,
      baseDelayMs: baseDelayMs * 2,
      replaySafe,
      jitter,
    });
  }
}

const inFlight = new Map<string, Promise<unknown>>();

export function dedupedFetch<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  const promise = fn().finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}
