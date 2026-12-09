import { describe, expect, it } from 'vitest'

import { signupCodeStatus } from '@/components/admin/StatusPill'
import { institutionLabel } from '@/lib/institutions'

const now = Date.parse('2026-12-07T12:00:00Z')
const days = (n: number) => new Date(now + n * 24 * 60 * 60 * 1000).toISOString()

describe('signup code status pill', () => {
  it('is Active with no expiry or a distant one', () => {
    expect(signupCodeStatus({ active: true }, now).label).toBe('Active')
    expect(signupCodeStatus({ active: true, expiresAt: days(30) }, now).label).toBe('Active')
  })

  it('is Expires soon within a week, and Expired after', () => {
    expect(signupCodeStatus({ active: true, expiresAt: days(3) }, now).label).toBe('Expires soon')
    expect(signupCodeStatus({ active: true, expiresAt: days(-1) }, now).label).toBe('Expired')
  })

  it('is Used up at its maximum, and Inactive when switched off', () => {
    expect(signupCodeStatus({ active: true, maxUses: 5, useCount: 5 }, now).label).toBe('Used up')
    expect(signupCodeStatus({ active: true, maxUses: 5, useCount: 4 }, now).label).toBe('Active')
    expect(signupCodeStatus({ active: false, expiresAt: days(-1) }, now).label).toBe('Inactive')
  })
})

describe('institution names', () => {
  it('uses full names, never "U of T"', () => {
    expect(institutionLabel('uoft')).toBe('University of Toronto')
    expect(institutionLabel('york')).toBe('York University')
    expect(institutionLabel('other')).toBe('Other')
  })

  it('shows an unknown code as is, and nothing when empty', () => {
    expect(institutionLabel('mcgill')).toBe('mcgill')
    expect(institutionLabel(null)).toBeNull()
    expect(institutionLabel('')).toBeNull()
  })
})
