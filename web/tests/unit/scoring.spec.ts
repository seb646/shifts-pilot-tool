import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { bandFor, scoreResponse, type ScoreResult, type ScoringSettings } from '@/lib/scoring'
import { joinNames, overviewSentences, prioritySentence } from '@/lib/scoring/summary'
import { readSurveyFile } from '@/lib/survey/content'
import type { AnswerMap, SurveyTree } from '@/lib/survey/types'
import { completeAnswers } from '../fixtures/survey'
import { allRated, miniSurvey, scoringFixtures } from '../fixtures/scoring'

const SECTIONS = ['team', 'design', 'data', 'dissemination', 'grants'] as const

const summarize = (r: ScoreResult) => ({
  percent: Object.fromEntries(r.sections.map((s) => [s.key, s.percent])),
  band: Object.fromEntries(r.sections.map((s) => [s.key, s.band])),
  strongest: r.strongest,
  growth: r.growth,
  consistent: r.consistent,
  shareSuccesses: r.shareSuccesses,
})

const settings = (over: Partial<ScoringSettings> = {}): ScoringSettings => ({
  matrixScoring: 'mean',
  scaleMode: 'spec',
  ...over,
})

describe('scoreResponse fixtures', () => {
  for (const fixture of scoringFixtures) {
    for (const scaleMode of ['spec', 'rescaled'] as const) {
      it(`${fixture.name} (${scaleMode})`, () => {
        const result = scoreResponse(miniSurvey, fixture.answers, settings({ scaleMode }))
        expect(summarize(result)).toEqual(fixture[scaleMode])
        expect(result.sections.map((s) => s.key)).toEqual(SECTIONS)
      })
    }
  }
})

describe('bands', () => {
  it('uses inclusive upper bounds', () => {
    expect([0, 20, 20.01, 40, 40.5, 60, 61, 80, 80.01, 100].map(bandFor)).toEqual([
      'beginning',
      'beginning',
      'emerging',
      'emerging',
      'progressing',
      'progressing',
      'leading',
      'leading',
      'transforming',
      'transforming',
    ])
  })

  it('isn’t thrown off by floating-point error (3 of 15 points is exactly 20%)', () => {
    // 3 / 15 * 100 is 20.000000000000004 in floating point.
    const answers = allRated('1')
    const team = scoreResponse(miniSurvey, answers).sections[0]
    expect(team.scorableCount).toBe(3)
    expect(team.percent).toBe(20)
    expect(team.band).toBe('beginning')
  })
})

describe('matrix scoring', () => {
  const answers = allRated('4', { T1: '5', T2: '4', 'T3.a': '2', 'T3.b': 'unsure', 'T3.c': '4' })

  it('"mean" counts a matrix as one question, averaging its rated rows', () => {
    const team = scoreResponse(miniSurvey, answers).sections[0]
    expect(team.scorableCount).toBe(3)
    expect(team.percent).toBe(80) // (5 + 4 + 3) / 15
  })

  it('"perRow" counts each rated row as its own question', () => {
    const team = scoreResponse(miniSurvey, answers, settings({ matrixScoring: 'perRow' }))
      .sections[0]
    expect(team.scorableCount).toBe(4)
    expect(team.percent).toBe(75) // (5 + 4 + 2 + 4) / 20
  })

  it('leaves out a matrix whose rows are all Unsure or N/A', () => {
    const team = scoreResponse(
      miniSurvey,
      allRated('3', { 'T3.a': 'na', 'T3.b': 'unsure', 'T3.c': 'na' }),
    ).sections[0]
    expect(team.scorableCount).toBe(2)
    expect(team.percent).toBe(60)
  })
})

describe('item-level strengths and growth', () => {
  const answers = scoringFixtures.find((f) => f.name.startsWith('mixed'))!.answers
  const result = scoreResponse(miniSurvey, answers)
  const section = (key: string) => result.sections.find((s) => s.key === key)!
  const keys = (items: { answerKey: string }[]) => items.map((i) => i.answerKey)

  it('uses matrix rows individually, not the averaged question score', () => {
    expect(keys(section('team').items)).toEqual(['T1', 'T2', 'T3.a', 'T3.b', 'T3.c'])
    expect(section('team').items.find((i) => i.answerKey === 'T3.b')!.points).toBeNull()
  })

  it('picks up to three strengths scoring 3 or more, highest first', () => {
    expect(keys(section('team').strengthItems)).toEqual(['T1', 'T2', 'T3.c'])
    expect(keys(section('data').strengthItems)).toEqual(['A1'])
  })

  it('leaves strengths empty when nothing scores 3 or more', () => {
    expect(section('design').strengthItems).toEqual([])
  })

  it('lists growth items scoring 1–3, lowest first', () => {
    expect(keys(section('team').growthItems)).toEqual(['T3.a'])
    expect(keys(section('design').growthItems)).toEqual(['D2', 'D1'])
    expect(section('design').growthMode).toBe('improve')
  })

  it('falls back to the lowest items as a stretch when nothing scores 1–3', () => {
    expect(keys(section('dissemination').growthItems)).toEqual(['S1', 'S2'])
    expect(section('dissemination').growthMode).toBe('stretch')
    const allFives = scoreResponse(miniSurvey, allRated('5', { G1: '4' }))
    const grants = allFives.sections.find((s) => s.key === 'grants')!
    expect(keys(grants.growthItems)).toEqual(['G1'])
    expect(grants.growthMode).toBe('stretch')
  })

  it('caps strengths at three and keeps survey order among equal scores', () => {
    const team = scoreResponse(miniSurvey, allRated('4')).sections[0]
    expect(keys(team.strengthItems)).toEqual(['T1', 'T2', 'T3.a'])
  })

  it('carries citations from the question and the row', () => {
    const row = section('team').items.find((i) => i.answerKey === 'T3.c')!
    expect(row.citations).toEqual(['Thompson 2011', 'DORA'])
    expect(row.label).toBe('Recruitment')
    expect(row.text).toBe('Row c')
  })

  it('has no items or growth mode for a section that wasn’t assessed', () => {
    const none = scoreResponse(miniSurvey, allRated('na')).sections[0]
    expect(none.assessed).toBe(false)
    expect(none.strengthItems).toEqual([])
    expect(none.growthItems).toEqual([])
    expect(none.growthMode).toBeNull()
  })
})

describe('answers that don’t count', () => {
  it('ignores answers to hidden matrix rows and unscored sections', () => {
    const answers: AnswerMap = { ...allRated('3'), 'VII.1': ['team'], 'I.1': 'york' }
    const result = scoreResponse(miniSurvey, answers)
    expect(result.sections.map((s) => s.key)).not.toContain('intake')
    expect(result.sections.map((s) => s.key)).not.toContain('concluding')
  })

  it('treats missing answers as not given', () => {
    const result = scoreResponse(miniSurvey, { 'I.3': 'yes', T1: '4' })
    const team = result.sections[0]
    expect(team.scorableCount).toBe(1)
    expect(team.percent).toBe(80)
    expect(result.strongest).toEqual(['team'])
    expect(result.growth).toEqual([])
  })
})

describe('Draft 3', () => {
  const draft3: SurveyTree = readSurveyFile(
    path.resolve(__dirname, '../../../content/survey-draft-3.yaml'),
  )
  const intake = (over: AnswerMap = {}): AnswerMap => ({
    'I.1': 'uoft',
    'I.2': ['social_sciences', 'medicine', 'engineering'],
    'I.3': 'yes',
    'I.4': 'yes',
    'I.5': 'yes',
    'II.8': 'yes',
    ...over,
  })

  it('scores a complete survey of 4s as Leading (80%) everywhere', () => {
    const result = scoreResponse(draft3, completeAnswers(draft3, intake(), '4'))
    expect(result.sections.map((s) => [s.key, s.percent, s.band])).toEqual(
      SECTIONS.map((k) => [k, 80, 'leading']),
    )
    expect(result.consistent).toBe(true)
    // II.8 is a yes/no question and isn't scored; II.9's rows are.
    const team = result.sections[0]
    expect(team.items.some((i) => i.questionKey === 'II.8')).toBe(false)
    expect(team.items.some((i) => i.questionKey === 'II.9')).toBe(true)
  })

  it('leaves section IV not assessed when I.3–I.5 are all No', () => {
    const answers = completeAnswers(draft3, intake({ 'I.3': 'no', 'I.4': 'no', 'I.5': 'no' }), '2')
    const result = scoreResponse(draft3, answers)
    const data = result.sections.find((s) => s.key === 'data')!
    expect(data.assessed).toBe(false)
    expect(data.band).toBeNull()
    expect(result.sections.filter((s) => s.assessed)).toHaveLength(4)
  })

  it('uses the canonical area names', () => {
    const result = scoreResponse(draft3, completeAnswers(draft3, intake(), '3'))
    expect(result.sections.map((s) => s.name)).toEqual([
      'Team and Environment',
      'Design and Methodology',
      'Data and Analysis',
      'Dissemination',
      'Grant Writing and Reporting',
    ])
  })
})

describe('summary sentences', () => {
  const mixed = scoringFixtures.find((f) => f.name.startsWith('mixed'))!.answers

  it('joins names in plain English', () => {
    expect(joinNames(['A'])).toBe('A')
    expect(joinNames(['A', 'B'])).toBe('A and B')
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C')
  })

  it('names the strongest and growth areas', () => {
    expect(overviewSentences(scoreResponse(miniSurvey, mixed))).toEqual([
      'Your strongest areas were Team and Environment and Dissemination.',
      'Your opportunities for growth are in Design and Methodology and Grant Writing and Reporting.',
    ])
  })

  it('uses the consistency message when every area has the same band', () => {
    expect(overviewSentences(scoreResponse(miniSurvey, allRated('3')))).toEqual([
      'You are consistent in strength across areas.',
    ])
  })

  it('gives only the strongest area when one area was assessed', () => {
    const one = scoreResponse(miniSurvey, allRated('na', { 'I.3': 'no', D1: '3' }))
    expect(overviewSentences(one)).toEqual(['Your strongest area was Design and Methodology.'])
  })

  it('describes VII.1 priorities', () => {
    expect(prioritySentence([])).toBeNull()
    expect(prioritySentence(['team', 'data'])).toBe(
      'You asked for additional advice on Team and Environment and Data and Analysis.',
    )
  })
})
