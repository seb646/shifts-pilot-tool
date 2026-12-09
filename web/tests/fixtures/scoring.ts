import type { AnswerMap, SurveyTree } from '@/lib/survey/types'

/**
 * A small survey shaped like Draft 3, small enough to score by hand:
 *   team:          T1, T2 (likert) + T3 (matrix a, b, c)
 *   design:        D1, D2
 *   data:          A1, A2          (shown only if I.3 is Yes or Unsure, like Draft 3's section IV)
 *   dissemination: S1, S2
 *   grants:        G1 + G2 (matrix a, b)
 * Every rated question uses the withNA scale (Unsure, N/A, 1–5).
 */
const likert = (key: string, label: string) => ({
  key,
  type: 'likert' as const,
  label,
  prompt: `Prompt for ${key}`,
  scale: 'withNA' as const,
})

export const miniSurvey: SurveyTree = {
  versionLabel: 'Scoring fixture',
  sections: [
    {
      key: 'intake',
      title: 'Intake',
      scored: false,
      questions: [
        {
          key: 'I.1',
          type: 'single',
          prompt: 'Institution',
          options: [
            { value: 'uoft', label: 'University of Toronto' },
            { value: 'york', label: 'York University' },
          ],
        },
        {
          key: 'I.3',
          type: 'single',
          prompt: 'Human data?',
          options: [
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: 'No' },
            { value: 'unsure', label: 'Unsure' },
          ],
        },
      ],
    },
    {
      key: 'team',
      title: 'Research Team and Environment',
      scored: true,
      questions: [
        likert('T1', 'Training'),
        likert('T2', 'Team Training'),
        {
          key: 'T3',
          type: 'matrix',
          label: 'Recruitment',
          prompt: 'Recruitment practices',
          scale: 'withNA',
          citations: [{ label: 'Thompson 2011' }],
          items: [
            { key: 'a', text: 'Row a' },
            { key: 'b', text: 'Row b' },
            { key: 'c', text: 'Row c', citations: [{ label: 'DORA' }] },
          ],
        },
      ],
    },
    {
      key: 'design',
      title: 'Research Design and Methodology',
      scored: true,
      questions: [likert('D1', 'Literature Review'), likert('D2', 'Sampling')],
    },
    {
      key: 'data',
      title: 'Research Data & Analysis',
      scored: true,
      displayCondition: { question: 'I.3', in: ['yes', 'unsure'] },
      questions: [likert('A1', 'Disaggregation'), likert('A2', 'Validation')],
    },
    {
      key: 'dissemination',
      title: 'Research Dissemination',
      scored: true,
      questions: [likert('S1', 'Co-authorship'), likert('S2', 'Terminology')],
    },
    {
      key: 'grants',
      title: 'Research Grant Writing and Reporting',
      scored: true,
      questions: [
        likert('G1', 'Funder Requirements'),
        {
          key: 'G2',
          type: 'matrix',
          label: 'Budget',
          prompt: 'Budget items',
          scale: 'withNA',
          items: [
            { key: 'a', text: 'Budget row a' },
            { key: 'b', text: 'Budget row b' },
          ],
        },
      ],
    },
    {
      key: 'concluding',
      title: 'Concluding',
      scored: false,
      questions: [
        {
          key: 'VII.1',
          type: 'multi',
          optional: true,
          prompt: 'Additional advice',
          options: [
            { value: 'team', label: 'Team and Environment' },
            { value: 'data', label: 'Data and Analysis' },
          ],
        },
      ],
    },
  ],
}

const RATED = [
  'T1',
  'T2',
  'T3.a',
  'T3.b',
  'T3.c',
  'D1',
  'D2',
  'A1',
  'A2',
  'S1',
  'S2',
  'G1',
  'G2.a',
  'G2.b',
]

/** Every rated item set to `value`, with I.3 = yes so section "data" shows. */
export const allRated = (value: string, over: AnswerMap = {}): AnswerMap => ({
  'I.1': 'uoft',
  'I.3': 'yes',
  ...Object.fromEntries(RATED.map((k) => [k, value])),
  ...over,
})

type Expected = {
  percent: Record<string, number | null>
  band: Record<string, string | null>
  strongest: string[]
  growth: string[]
  consistent: boolean
  shareSuccesses: string[]
}

export type ScoringFixture = {
  name: string
  answers: AnswerMap
  /** Expected output for each scaleMode, with matrixScoring "mean". */
  spec: Expected
  rescaled: Expected
}

const five = <T>(team: T, design: T, data: T, dissemination: T, grants: T) => ({
  team,
  design,
  data,
  dissemination,
  grants,
})

/**
 * Hand-scored answer sets. Spec percent = sum / (5 × n) × 100; rescaled = (mean − 1) / 4 × 100.
 * A matrix counts as one question scored as the mean of its rated rows.
 */
export const scoringFixtures: ScoringFixture[] = [
  {
    name: 'all ones',
    answers: allRated('1'),
    spec: {
      percent: five(20, 20, 20, 20, 20),
      band: five('beginning', 'beginning', 'beginning', 'beginning', 'beginning'),
      strongest: [],
      growth: [],
      consistent: true,
      shareSuccesses: [],
    },
    rescaled: {
      percent: five(0, 0, 0, 0, 0),
      band: five('beginning', 'beginning', 'beginning', 'beginning', 'beginning'),
      strongest: [],
      growth: [],
      consistent: true,
      shareSuccesses: [],
    },
  },
  {
    name: 'all fives',
    answers: allRated('5'),
    spec: {
      percent: five(100, 100, 100, 100, 100),
      band: five('transforming', 'transforming', 'transforming', 'transforming', 'transforming'),
      strongest: [],
      growth: [],
      consistent: true,
      shareSuccesses: ['team', 'design', 'data', 'dissemination', 'grants'],
    },
    rescaled: {
      percent: five(100, 100, 100, 100, 100),
      band: five('transforming', 'transforming', 'transforming', 'transforming', 'transforming'),
      strongest: [],
      growth: [],
      consistent: true,
      shareSuccesses: ['team', 'design', 'data', 'dissemination', 'grants'],
    },
  },
  {
    // team: 5, 4, mean(2, –, 4)=3 → 12/15 = 80        rescaled mean 4 → 75
    // design: 2, 1 → 3/10 = 30                         mean 1.5 → 12.5
    // data: 3, N/A → 3/5 = 60                          mean 3 → 50
    // dissemination: 4, 4 → 80                         mean 4 → 75
    // grants: 1, mean(3, N/A)=3 → 4/10 = 40            mean 2 → 25
    name: 'mixed, with a tie at the top and Unsure/N/A matrix rows',
    answers: allRated('4', {
      T1: '5',
      T2: '4',
      'T3.a': '2',
      'T3.b': 'unsure',
      'T3.c': '4',
      D1: '2',
      D2: '1',
      A1: '3',
      A2: 'na',
      G1: '1',
      'G2.a': '3',
      'G2.b': 'na',
    }),
    spec: {
      percent: five(80, 30, 60, 80, 40),
      band: five('leading', 'emerging', 'progressing', 'leading', 'emerging'),
      strongest: ['team', 'dissemination'],
      growth: ['design', 'grants'],
      consistent: false,
      shareSuccesses: ['team', 'dissemination'],
    },
    rescaled: {
      percent: five(75, 12.5, 50, 75, 25),
      band: five('leading', 'beginning', 'progressing', 'leading', 'emerging'),
      strongest: ['team', 'dissemination'],
      growth: ['design', 'grants'],
      consistent: false,
      shareSuccesses: ['team', 'dissemination'],
    },
  },
  {
    name: 'every answer Not applicable or Unsure',
    answers: allRated('na', { T1: 'unsure', 'G2.a': 'unsure' }),
    spec: {
      percent: five(null, null, null, null, null),
      band: five(null, null, null, null, null),
      strongest: [],
      growth: [],
      consistent: false,
      shareSuccesses: [],
    },
    rescaled: {
      percent: five(null, null, null, null, null),
      band: five(null, null, null, null, null),
      strongest: [],
      growth: [],
      consistent: false,
      shareSuccesses: [],
    },
  },
  {
    // I.3 = no hides "data"; its stale answers (5s) must not count.
    // team 2,2,mean(2,2,2) → 6/15 = 40; design 3,3 → 60; dissemination 4,3 → 70; grants 2, mean(1,3)=2 → 40
    name: 'hidden data section, with stale answers left in it',
    answers: allRated('2', {
      'I.3': 'no',
      A1: '5',
      A2: '5',
      D1: '3',
      D2: '3',
      S1: '4',
      S2: '3',
      'G2.a': '1',
      'G2.b': '3',
    }),
    spec: {
      percent: five(40, 60, null, 70, 40),
      band: five('emerging', 'progressing', null, 'leading', 'emerging'),
      strongest: ['dissemination'],
      growth: ['team', 'grants'],
      consistent: false,
      shareSuccesses: ['dissemination'],
    },
    rescaled: {
      // team mean 2 → 25; design 3 → 50; dissemination 3.5 → 62.5; grants 2 → 25
      percent: five(25, 50, null, 62.5, 25),
      band: five('emerging', 'progressing', null, 'leading', 'emerging'),
      strongest: ['dissemination'],
      growth: ['team', 'grants'],
      consistent: false,
      shareSuccesses: ['dissemination'],
    },
  },
  {
    // team 5,4,mean(3,3,3) → 80; design 2,1 → 30; data 2,2 → 40; dissemination 2,2 → 40;
    // grants 4, mean(3,4)=3.5 → 75. Growth cutoff is the 2nd lowest (40), shared by two sections.
    name: 'tie at the growth cutoff',
    answers: allRated('2', {
      T1: '5',
      T2: '4',
      'T3.a': '3',
      'T3.b': '3',
      'T3.c': '3',
      D1: '2',
      D2: '1',
      G1: '4',
      'G2.a': '3',
      'G2.b': '4',
    }),
    spec: {
      percent: five(80, 30, 40, 40, 75),
      band: five('leading', 'emerging', 'emerging', 'emerging', 'leading'),
      strongest: ['team'],
      growth: ['design', 'data', 'dissemination'],
      consistent: false,
      shareSuccesses: ['team'],
    },
    rescaled: {
      // team mean 4 → 75; design 1.5 → 12.5; data 2 → 25; dissemination 2 → 25; grants 3.75 → 68.75
      percent: five(75, 12.5, 25, 25, 68.75),
      band: five('leading', 'beginning', 'emerging', 'emerging', 'leading'),
      strongest: ['team'],
      growth: ['design', 'data', 'dissemination'],
      consistent: false,
      shareSuccesses: ['team'],
    },
  },
  {
    // All Leading in spec: team 80, design 70, data 80, dissemination 70, grants (4 + 3.5)/10 = 75.
    // Rescaled spreads them across two bands: 75, 62.5, 75, 62.5, 68.75 (all Leading again).
    name: 'every section in the same band',
    answers: allRated('4', { D2: '3', S2: '3', 'G2.a': '3' }),
    spec: {
      percent: five(80, 70, 80, 70, 75),
      band: five('leading', 'leading', 'leading', 'leading', 'leading'),
      strongest: [],
      growth: [],
      consistent: true,
      shareSuccesses: ['team', 'data'],
    },
    rescaled: {
      percent: five(75, 62.5, 75, 62.5, 68.75),
      band: five('leading', 'leading', 'leading', 'leading', 'leading'),
      strongest: [],
      growth: [],
      consistent: true,
      shareSuccesses: ['team', 'data'],
    },
  },
  {
    name: 'only one assessed section',
    answers: allRated('na', { 'I.3': 'no', D1: '3' }),
    spec: {
      percent: five(null, 60, null, null, null),
      band: five(null, 'progressing', null, null, null),
      strongest: ['design'],
      growth: [],
      consistent: false,
      shareSuccesses: [],
    },
    rescaled: {
      percent: five(null, 50, null, null, null),
      band: five(null, 'progressing', null, null, null),
      strongest: ['design'],
      growth: [],
      consistent: false,
      shareSuccesses: [],
    },
  },
  {
    // Mean 2.5 everywhere except team: spec 50% (Progressing), rescaled 37.5% (Emerging).
    // team: 3,3,mean(3,3,3) → 60 / rescaled 50.
    name: 'switching scaleMode moves sections across a band boundary',
    answers: allRated('3', {
      D1: '2',
      A1: '2',
      S1: '2',
      G1: '2',
      'G2.a': '3',
      'G2.b': '3',
    }),
    spec: {
      percent: five(60, 50, 50, 50, 50),
      band: five('progressing', 'progressing', 'progressing', 'progressing', 'progressing'),
      strongest: [],
      growth: [],
      consistent: true,
      shareSuccesses: [],
    },
    rescaled: {
      percent: five(50, 37.5, 37.5, 37.5, 37.5),
      band: five('progressing', 'emerging', 'emerging', 'emerging', 'emerging'),
      strongest: ['team'],
      growth: ['design', 'data', 'dissemination', 'grants'],
      consistent: false,
      shareSuccesses: [],
    },
  },
]
