import { describe, expect, it } from 'vitest'

import { apaAuthor, apaAuthors, apaReference, apaReferenceText } from '@/lib/feedback/apa'

const italics = (src: Parameters<typeof apaReference>[0]) =>
  apaReference(src)
    .filter((s) => s.italic)
    .map((s) => s.text)

describe('APA references', () => {
  it('turns given names into initials', () => {
    expect(apaAuthor('Del Fiol, Guilherme')).toBe('Del Fiol, G.')
    expect(apaAuthor('Guzman, J. Ricardo')).toBe('Guzman, J. R.')
    expect(apaAuthor('Sartre, Jean-Paul')).toBe('Sartre, J.-P.')
    expect(apaAuthor('World Health Organization')).toBe('World Health Organization')
  })

  it('joins author lists the APA 7 way', () => {
    expect(apaAuthors('Haverfield, Jenna')).toBe('Haverfield, J.')
    expect(apaAuthors('Haverfield, Jenna; Tannenbaum, Cara')).toBe('Haverfield, J., & Tannenbaum, C.')
    expect(apaAuthors('A, B; C, D; E, F')).toBe('A, B., C, D., & E, F.')
    const many = Array.from({ length: 22 }, (_, i) => `Name${i + 1}, X`).join('; ')
    expect(apaAuthors(many)).toBe(
      `${Array.from({ length: 19 }, (_, i) => `Name${i + 1}, X.`).join(', ')}, . . . Name22, X.`,
    )
    expect(apaAuthors(null)).toBeNull()
  })

  it('formats a journal article with the journal in italics and the DOI last', () => {
    const src = {
      authors: 'Haverfield, Jenna; Tannenbaum, Cara',
      year: 2021,
      title: 'A 10-year longitudinal evaluation of science policy interventions',
      publication: 'Health Research Policy and Systems',
      itemType: 'journalArticle',
      href: 'https://doi.org/10.1186/s12961-021-00741-x',
    }
    expect(apaReferenceText(src)).toBe(
      'Haverfield, J., & Tannenbaum, C. (2021). A 10-year longitudinal evaluation of science policy interventions. Health Research Policy and Systems. https://doi.org/10.1186/s12961-021-00741-x',
    )
    expect(italics(src)).toEqual(['Health Research Policy and Systems'])
  })

  it('italicizes the title of standalone works and handles missing authors and dates', () => {
    const page = { authors: 'CRC', year: null, title: 'Frequently asked questions', publication: 'CRC', itemType: 'webpage', href: null }
    expect(apaReferenceText(page)).toBe('CRC. (n.d.). Frequently asked questions.')
    expect(italics(page)).toEqual(['Frequently asked questions.'])

    const untitled = { authors: null, year: 2020, title: 'Equity in research?', publication: 'Some Press', itemType: 'book', href: null }
    expect(apaReferenceText(untitled)).toBe('Equity in research? (2020). Some Press.')

    const chapter = { authors: 'Lee, Ann', year: 2019, title: 'A chapter', publication: 'The Book', itemType: 'bookSection', href: null }
    expect(apaReferenceText(chapter)).toBe('Lee, A. (2019). A chapter. In The Book.')
    expect(italics(chapter)).toEqual(['The Book'])
  })
})
