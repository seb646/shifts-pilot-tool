import { describe, expect, it } from 'vitest'

import { checkUsernames, parseUsernames, temporaryPassword } from '@/lib/admin/accountsAdmin'
import { csvCell, csvLine, parseFilters } from '@/lib/admin/exports'
import { anonymousId, participantIdFor } from '@/lib/participants'

describe('participant IDs', () => {
  it('pads account numbers and makes random anonymous IDs', () => {
    expect(participantIdFor(30)).toBe('P-0030')
    expect(participantIdFor(12345)).toBe('P-12345')
    expect(anonymousId()).toMatch(/^A-[0-9a-f]{8}$/)
    expect(anonymousId()).not.toBe(anonymousId())
  })
})

describe('CSV cells', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('plain')).toBe('plain')
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('two\nlines')).toBe('"two\nlines"')
    expect(csvCell(null)).toBe('')
    expect(csvCell(4)).toBe('4')
    expect(csvLine(['a', null, 'b,c'])).toBe('a,,"b,c"\r\n')
  })

  it('defuses formulas but leaves negative numbers alone', () => {
    expect(csvCell('=1+1')).toBe("'=1+1")
    expect(csvCell('+SUM(A1)')).toBe("'+SUM(A1)")
    expect(csvCell('@cmd')).toBe("'@cmd")
    expect(csvCell('-x')).toBe("'-x")
    expect(csvCell('-3.5')).toBe('-3.5')
  })
})

describe('export filters', () => {
  const parse = (q: string) => parseFilters(new URLSearchParams(q))
  it('accepts the documented parameters', () => {
    expect(parse('format=long&cohort=Temerty%20pilot&institution=york&from=2026-12-01&to=2026-12-31&response=7')).toEqual({
      format: 'long',
      filters: { cohort: 'Temerty pilot', institution: 'york', from: '2026-12-01', to: '2026-12-31', response: 7 },
    })
    expect(parse('')).toMatchObject({ format: 'wide', filters: { cohort: null } })
  })
  it('rejects bad values', () => {
    expect(parse('format=xlsx')).toHaveProperty('error')
    expect(parse('institution=harvard')).toHaveProperty('error')
    expect(parse('from=12/01/2026')).toHaveProperty('error')
    expect(parse('response=abc')).toHaveProperty('error')
  })
})

describe('bulk usernames', () => {
  it('reads the first column, skipping a header, blank lines and a BOM', () => {
    expect(parseUsernames('﻿Username,Note\r\nalpha,x\r\n\r\nbeta\n')).toEqual(['alpha', 'beta'])
    expect(parseUsernames('alpha\tx\nbeta;y')).toEqual(['alpha', 'beta'])
  })
  it('lowercases, and skips invalid and repeated names with reasons', () => {
    const { valid, skipped } = checkUsernames(['Alpha', 'alpha', 'no spaces', 'ok-2'])
    expect(valid).toEqual(['alpha', 'ok-2'])
    expect(skipped.map((s) => s.username)).toEqual(['alpha', 'no spaces'])
  })
})

describe('temporary passwords', () => {
  it('are 14 characters without look-alike letters', () => {
    for (let i = 0; i < 50; i++) {
      const p = temporaryPassword()
      expect(p).toMatch(/^[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}$/)
    }
  })
})
