import { RateLimiter } from '@/lib/rateLimit'
import { describe, expect, it } from 'vitest'

describe('RateLimiter', () => {
  it('blocks after max attempts and resets after the window', () => {
    let now = 0
    const limiter = new RateLimiter(() => now)
    const limit = { max: 3, windowMs: 1000 }
    expect([1, 2, 3].map(() => limiter.hit('ip:1', limit).allowed)).toEqual([true, true, true])
    const blocked = limiter.hit('ip:1', limit)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterMs).toBe(1000)
    expect(limiter.hit('ip:2', limit).allowed).toBe(true)
    now = 1000
    expect(limiter.hit('ip:1', limit).allowed).toBe(true)
  })

  it('requires every key to be under its limit', () => {
    const limiter = new RateLimiter(() => 0)
    const tight = { max: 1, windowMs: 60_000 }
    const loose = { max: 100, windowMs: 60_000 }
    expect(
      limiter.hitAll([
        ['user:a', tight],
        ['ip:1', loose],
      ]).allowed,
    ).toBe(true)
    const second = limiter.hitAll([
      ['user:a', tight],
      ['ip:1', loose],
    ])
    expect(second.allowed).toBe(false)
    expect(second.retryAfterMs).toBe(60_000)
  })
})
