/**
 * Fixed-window in-memory rate limiter.
 *
 * Fine for a single app container (the test deployment and the planned U of T setup).
 * If the app is ever scaled to several replicas, move this to Postgres or Redis.
 * Payload's own per-username lockout (maxLoginAttempts/lockTime on Users) still applies on top.
 */
type Bucket = { count: number; resetAt: number }

export type Limit = { max: number; windowMs: number }

/** RATE_LIMIT_SCALE multiplies every max (e.g. 20 for end-to-end tests). Leave unset in production. */
const scale = Math.max(1, Number(process.env.RATE_LIMIT_SCALE) || 1)
const limit = (max: number, windowMinutes: number): Limit => ({
  max: max * scale,
  windowMs: windowMinutes * 60_000,
})

export const LIMITS = {
  loginPerIp: limit(20, 15),
  loginPerUsername: limit(8, 15),
  signupPerIp: limit(10, 15),
  // A whole room signing up at once shares one code, so this is generous.
  signupPerCode: limit(60, 5),
  // "Generate one" on the signup form: a room on one network may press it many times.
  suggestPerIp: limit(120, 5),
  // Results PDFs are built on each click; this only stops runaway repeat requests.
  reportPerUser: limit(30, 15),
} satisfies Record<string, Limit>

export class RateLimiter {
  private buckets = new Map<string, Bucket>()
  constructor(private now: () => number = Date.now) {}

  /** Records one attempt; returns whether it is allowed and how long until the window resets. */
  hit(key: string, limit: Limit): { allowed: boolean; retryAfterMs: number } {
    const now = this.now()
    let bucket = this.buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + limit.windowMs }
      this.buckets.set(key, bucket)
    }
    bucket.count += 1
    if (this.buckets.size > 10_000) this.sweep(now)
    return { allowed: bucket.count <= limit.max, retryAfterMs: Math.max(0, bucket.resetAt - now) }
  }

  /** Checks several keys at once; every key is counted, and all must be under their limits. */
  hitAll(entries: Array<[string, Limit]>) {
    const results = entries.map(([key, limit]) => this.hit(key, limit))
    const blocked = results.filter((r) => !r.allowed)
    return {
      allowed: blocked.length === 0,
      retryAfterMs: Math.max(0, ...blocked.map((r) => r.retryAfterMs)),
    }
  }

  reset(key: string) {
    this.buckets.delete(key)
  }

  private sweep(now: number) {
    for (const [key, bucket] of this.buckets) if (bucket.resetAt <= now) this.buckets.delete(key)
  }
}

const globalForLimiter = globalThis as unknown as { __shiftsRateLimiter?: RateLimiter }
export const rateLimiter = (globalForLimiter.__shiftsRateLimiter ??= new RateLimiter())

export const minutes = (ms: number) => Math.max(1, Math.ceil(ms / 60_000))
