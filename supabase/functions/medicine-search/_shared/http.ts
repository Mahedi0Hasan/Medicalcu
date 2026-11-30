/** fetch with a per-attempt timeout and exponential-backoff retries on 429 / 5xx / network errors. */
export interface RetryOptions {
  timeoutMs?: number
  retries?: number
  baseDelayMs?: number
  maxDelayMs?: number
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

export class UpstreamError extends Error {
  status: number
  retryAfterMs?: number
  constructor(message: string, status: number, retryAfterMs?: number) {
    super(message)
    this.name = 'UpstreamError'
    this.status = status
    this.retryAfterMs = retryAfterMs
  }
}

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504])

export function parseRetryAfter(h: string | null, now = Date.now()): number | undefined {
  if (!h) return undefined
  const secs = Number(h)
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000)
  const at = Date.parse(h)
  return Number.isNaN(at) ? undefined : Math.max(0, at - now)
}

export async function fetchWithRetry(url: string, init: RequestInit, opts: RetryOptions = {}): Promise<Response> {
  const {
    timeoutMs = 8000, retries = 2, baseDelayMs = 300, maxDelayMs = 4000,
    fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = opts
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs)
    try {
      const res = await fetchImpl(url, { ...init, signal: ctrl.signal })
      if (res.ok) return res
      const retryAfter = parseRetryAfter(res.headers.get('retry-after'))
      lastErr = new UpstreamError(`upstream ${res.status}`, res.status, retryAfter)
      // A Retry-After longer than our max wait (e.g. a monthly quota) is not worth retrying.
      if (!RETRYABLE.has(res.status) || attempt === retries || (retryAfter ?? 0) > maxDelayMs) throw lastErr
      await sleep(Math.min(maxDelayMs, retryAfter ?? baseDelayMs * 2 ** attempt))
    } catch (e) {
      if (e instanceof UpstreamError && (!RETRYABLE.has(e.status) || attempt === retries || (e.retryAfterMs ?? 0) > maxDelayMs)) throw e
      lastErr = e instanceof UpstreamError ? e : new UpstreamError(e instanceof Error ? e.message : String(e), 0)
      if (attempt === retries) throw lastErr
      if (!(e instanceof UpstreamError)) await sleep(Math.min(maxDelayMs, baseDelayMs * 2 ** attempt))
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastErr
}
