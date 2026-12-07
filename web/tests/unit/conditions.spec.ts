import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { conditionErrors, evaluateCondition } from '@/lib/survey/conditions'
import { readSurveyFile } from '@/lib/survey/content'
import {
  computeVisibility,
  isValidValue,
  locateAnswerKey,
  surveyErrors,
  unansweredFor,
} from '@/lib/survey/tree'
import type { AnswerMap, SurveyTree } from '@/lib/survey/types'

const draft3: SurveyTree = readSurveyFile(
  path.resolve(__dirname, '../../../content/survey-draft-3.yaml'),
)

const intake = (over: AnswerMap = {}): AnswerMap => ({
  'I.1': 'uoft',
  'I.2': ['natural_sciences'],
  'I.3': 'no',
  'I.4': 'no',
  'I.5': 'no',
  ...over,
})
const visible = (answers: AnswerMap) => computeVisibility(draft3, answers)

describe('evaluateCondition', () => {
  it('treats no condition as always shown', () => {
    expect(evaluateCondition(null, {})).toBe(true)
  })
  it('matches "in" against single and multi answers', () => {
    expect(evaluateCondition({ question: 'a', in: ['yes', 'unsure'] }, { a: 'unsure' })).toBe(true)
    expect(evaluateCondition({ question: 'a', in: ['yes'] }, { a: 'no' })).toBe(false)
    expect(evaluateCondition({ question: 'a', in: ['x'] }, { a: ['y', 'x'] })).toBe(true)
  })
  it('matches "includes" against multi answers', () => {
    expect(evaluateCondition({ question: 'a', includes: 'x' }, { a: ['x', 'y'] })).toBe(true)
    expect(evaluateCondition({ question: 'a', includes: 'z' }, { a: ['x', 'y'] })).toBe(false)
  })
  it('is false when the referenced question has no answer', () => {
    expect(evaluateCondition({ question: 'a', in: ['yes'] }, {})).toBe(false)
  })
  it('combines any/all, nested', () => {
    const c = {
      all: [
        { question: 'a', in: ['1'] },
        {
          any: [
            { question: 'b', in: ['1'] },
            { question: 'c', in: ['1'] },
          ],
        },
      ],
    }
    expect(evaluateCondition(c, { a: '1', c: '1' })).toBe(true)
    expect(evaluateCondition(c, { a: '1' })).toBe(false)
  })
})

describe('conditionErrors', () => {
  it('accepts valid rules', () => {
    expect(
      conditionErrors({
        any: [
          { question: 'I.3', in: ['yes'] },
          { question: 'I.2', includes: 'x' },
        ],
      }),
    ).toEqual([])
  })
  it('rejects malformed rules', () => {
    expect(conditionErrors('I.3 = yes')).not.toEqual([])
    expect(conditionErrors({ question: 'I.3' })).not.toEqual([])
    expect(conditionErrors({ question: 'I.3', in: [], includes: 'x' })).not.toEqual([])
    expect(conditionErrors({ any: [] })).not.toEqual([])
    expect(conditionErrors({ any: [{ question: 'a', in: ['1'] }], all: [] })).not.toEqual([])
  })
})

describe('Draft 3 content', () => {
  it('is structurally valid', () => {
    expect(surveyErrors(draft3)).toEqual([])
  })
  it('has every section and question from the draft', () => {
    expect(draft3.sections.map((s) => s.key)).toEqual([
      'intake',
      'team',
      'design',
      'data',
      'dissemination',
      'grants',
      'concluding',
    ])
    expect(draft3.sections.map((s) => s.questions.length)).toEqual([5, 9, 14, 6, 7, 5, 1])
  })
  it('flags a condition that points at a later or unknown question', () => {
    const broken = structuredClone(draft3)
    broken.sections[0].questions[0].displayCondition = { question: 'I.3', in: ['yes'] }
    broken.sections[1].questions[0].displayCondition = { question: 'X.9', in: ['yes'] }
    const errors = surveyErrors(broken)
    expect(errors.some((e) => e.includes('"I.3", which isn\'t an earlier question'))).toBe(true)
    expect(errors.some((e) => e.includes('"X.9"'))).toBe(true)
  })
  it('flags condition values that aren’t answers to the question', () => {
    const broken = structuredClone(draft3)
    broken.sections[1].questions[0].displayCondition = { question: 'I.3', in: ['maybe'] }
    expect(surveyErrors(broken)).toContain('Question "II.1": "maybe" isn\'t an answer to "I.3".')
  })
})

describe('Draft 3 display rules', () => {
  it('always shows intake, team, dissemination, grants and concluding', () => {
    const v = visible(intake())
    for (const key of ['intake', 'team', 'dissemination', 'grants', 'concluding'])
      expect(v.sections.has(key)).toBe(true)
  })

  it('shows discipline subsections only for the disciplines chosen in I.2 (several can show)', () => {
    const all = { 'I.3': 'yes', 'I.4': 'yes', 'I.5': 'yes' }
    const ss = visible(intake({ ...all, 'I.2': ['social_sciences'] }))
    expect([...ss.subsections]).toEqual(['design/social_science'])
    expect(ss.questions.has('III.3')).toBe(true)
    expect(ss.questions.has('III.10')).toBe(false)
    expect(ss.questions.has('III.14')).toBe(false)

    const medEng = visible(intake({ ...all, 'I.2': ['medicine', 'engineering'] }))
    expect([...medEng.subsections]).toEqual(['design/medicine', 'design/engineering'])
    expect(medEng.questions.has('III.10')).toBe(true)
    expect(medEng.questions.has('III.14')).toBe(true)
    expect(medEng.questions.has('III.3')).toBe(false)

    const natural = visible(intake({ ...all, 'I.2': ['natural_sciences'] }))
    expect(natural.subsections.size).toBe(0)
  })

  it('treats Unsure like Yes for I.3–I.5 gating', () => {
    const yes = visible(intake({ 'I.2': ['social_sciences'], 'I.3': 'yes' }))
    const unsure = visible(intake({ 'I.2': ['social_sciences'], 'I.3': 'unsure' }))
    const no = visible(intake({ 'I.2': ['social_sciences'], 'I.3': 'no' }))
    for (const q of ['III.3', 'III.5', 'III.7', 'III.8', 'III.9', 'IV.1', 'IV.3', 'V.2']) {
      expect(yes.questions.has(q), q).toBe(true)
      expect(unsure.questions.has(q), q).toBe(true)
      expect(no.questions.has(q), q).toBe(false)
    }
  })

  it('gates I.4-only questions on research sites', () => {
    const sites = visible(intake({ 'I.4': 'yes' }))
    expect(sites.questions.has('III.2')).toBe(true)
    expect(sites.questions.has('IV.5')).toBe(true)
    const human = visible(intake({ 'I.3': 'yes' }))
    expect(human.questions.has('III.2')).toBe(false)
    expect(human.questions.has('IV.5')).toBe(false)
  })

  it('uses "any of" for multi-question gates (III.1, III.4, III.6, III.14, V.3–V.6)', () => {
    const users = visible(intake({ 'I.2': ['engineering', 'social_sciences'], 'I.5': 'yes' }))
    expect(users.questions.has('III.1')).toBe(true) // I.3/4/5
    expect(users.questions.has('III.14')).toBe(true) // I.3 or I.5
    expect(users.questions.has('V.4')).toBe(true) // I.3 or I.5
    expect(users.questions.has('V.3')).toBe(true) // I.3/4/5
    expect(users.questions.has('III.4')).toBe(false) // I.3 or I.4
    const sites = visible(intake({ 'I.2': ['social_sciences'], 'I.4': 'unsure' }))
    expect(sites.questions.has('III.4')).toBe(true)
    expect(sites.questions.has('III.6')).toBe(true)
    expect(sites.questions.has('V.6')).toBe(true)
    expect(sites.questions.has('V.5')).toBe(false) // I.3 or I.5
  })

  it('shows section IV only when any of I.3–I.5 is Yes or Unsure', () => {
    expect(visible(intake()).sections.has('data')).toBe(false)
    expect(visible(intake({ 'I.5': 'unsure' })).sections.has('data')).toBe(true)
    expect(visible(intake({ 'I.4': 'yes' })).sections.has('data')).toBe(true)
  })

  it('hides every IV question when section IV is hidden, even ungated ones', () => {
    const v = visible(intake())
    for (const q of ['IV.2', 'IV.4', 'IV.6']) expect(v.questions.has(q)).toBe(false)
  })

  it('shows II.9 only when II.8 is Yes', () => {
    expect(visible(intake({ 'II.8': 'yes' })).questions.has('II.9')).toBe(true)
    expect(visible(intake({ 'II.8': 'no' })).questions.has('II.9')).toBe(false)
    expect(visible(intake()).questions.has('II.9')).toBe(false)
  })

  it('shows VI.5 rows d and f only with human data', () => {
    const no = visible(intake())
    expect(no.answerKeys.has('VI.5.b')).toBe(true)
    expect(no.answerKeys.has('VI.5.d')).toBe(false)
    expect(no.answerKeys.has('VI.5.f')).toBe(false)
    const yes = visible(intake({ 'I.3': 'unsure' }))
    expect(yes.answerKeys.has('VI.5.d')).toBe(true)
    expect(yes.answerKeys.has('VI.5.f')).toBe(true)
  })

  it('keeps hidden answers out of visibleAnswers', () => {
    const answers = intake({ 'I.2': ['social_sciences'], 'I.3': 'yes', 'III.3': '4', 'IV.1': '2' })
    expect(visible(answers).visibleAnswers['III.3']).toBe('4')
    answers['I.3'] = 'no'
    const v = visible(answers)
    expect(v.visibleAnswers['III.3']).toBeUndefined()
    expect(v.visibleAnswers['IV.1']).toBeUndefined()
    expect(v.visibleAnswers['I.3']).toBe('no')
  })
})

describe('unansweredFor', () => {
  it('lists every visible required question and matrix row, skipping optional ones', () => {
    const missing = unansweredFor(draft3, intake())
    const keys = missing.map((m) => m.answerKey)
    expect(keys).toContain('II.1')
    expect(keys).toContain('II.3.b')
    expect(keys).toContain('II.8')
    expect(keys).not.toContain('II.9.b')
    expect(keys).not.toContain('IV.2')
    expect(keys).not.toContain('VII.1')
    expect(keys).not.toContain('I.1')
  })
  it('treats an empty multi-select as unanswered', () => {
    const keys = unansweredFor(draft3, intake({ 'I.2': [] })).map((m) => m.answerKey)
    expect(keys).toContain('I.2')
  })
})

describe('answer values', () => {
  const q = (key: string) => locateAnswerKey(draft3, key)!.question
  it('accepts the scale values for likert and matrix questions', () => {
    expect(isValidValue(q('II.6'), 'na')).toBe(true) // withNA
    expect(isValidValue(q('II.1'), 'na')).toBe(false) // noNA
    expect(isValidValue(q('II.1'), '5')).toBe(true)
    expect(isValidValue(q('II.3.b'), 'unsure')).toBe(true)
    expect(isValidValue(q('II.1'), '6')).toBe(false)
  })
  it('accepts option values for single, multi and yes/no', () => {
    expect(isValidValue(q('I.1'), 'york')).toBe(true)
    expect(isValidValue(q('I.1'), ['york'])).toBe(false)
    expect(isValidValue(q('I.2'), ['medicine', 'engineering'])).toBe(true)
    expect(isValidValue(q('I.2'), ['medicine', 'medicine'])).toBe(false)
    expect(isValidValue(q('I.2'), ['law'])).toBe(false)
    expect(isValidValue(q('II.8'), 'yes')).toBe(true)
    expect(isValidValue(q('II.8'), 'unsure')).toBe(false)
  })
  it('locates matrix rows by answer key', () => {
    const found = locateAnswerKey(draft3, 'II.9.h')
    expect(found?.question.key).toBe('II.9')
    expect(found?.item?.key).toBe('h')
    expect(locateAnswerKey(draft3, 'II.9')).toBeNull()
  })
})
