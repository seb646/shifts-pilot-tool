import { afterEach, describe, expect, it } from 'vitest'

import { generate, rerank } from '@/lib/ai'
import { standinGenerate } from '@/lib/ai/standin'
import {
  buildAreaPrompt,
  buildPriorityPrompt,
  fill,
  loadPrompt,
  parsePromptFile,
  promptVersion,
  STRENGTH_STEMS,
} from '@/lib/feedback/prompts'
import { sourceLabel } from '@/lib/feedback/labels'
import { partsToString, referenceHref, renderFeedback } from '@/lib/feedback/render'
import { areaSchema, prioritySchema } from '@/lib/feedback/schema'
import { selectPassages } from '@/lib/feedback/select'
import { reportState } from '@/lib/feedback/store'
import { emptyContent, type ReportContent } from '@/lib/feedback/types'
import {
  checkArea,
  checkPriority,
  countSources,
  filterMarkers,
  markerIds,
  normalizeMarkers,
  salvageArea,
  salvagePriority,
  sentences,
  SOURCE_RULES_V4,
  sourceRulesFor,
  stripMarkers,
} from '@/lib/feedback/validate'
import type { ItemScore } from '@/lib/scoring'

const ids = ['P1', 'P2', 'P3']
const part = (text: string) => ({ text })
const goodArea = {
  strengthsSummary: part('You are designing more inclusive research by testing wording.'),
  growthSummary: part('You can build further strength in this area by planning breaks. Trauma-informed work offers choice [P2].'),
  shortTermGoal: { text: 'Pilot your interview guide with community members.', rationale: 'Pilot testing catches exclusionary wording early [P1].' },
  longerTermGoal: { text: 'Build a participatory design group.', rationale: 'Participatory design shares decisions [P1, P3].' },
}

describe('reply validation (inline citations)', () => {
  it('accepts a correct area reply and reads citations from the markers', () => {
    const r = checkArea(goodArea, ids, true)
    expect(r.problems).toEqual([])
    expect(r.value.growthSummary?.citations).toEqual(['P2'])
    expect(r.value.longerTermGoal?.citations).toEqual(['P1', 'P3'])
    expect(r.value.longerTermGoal?.rationale).toBe('Participatory design shares decisions [P1, P3].')
  })

  it('flags markers outside the supplied passages and goals without any marker', () => {
    const r = checkArea({ ...goodArea, shortTermGoal: { text: 'Do a thing.', rationale: 'Because [P9].' }, longerTermGoal: { text: 'Do more.', rationale: 'Because.' } }, ids, true)
    expect(r.problems).toEqual([
      'shortTermGoal cites P9, which is not among the passages supplied.',
      'longerTermGoal must cite at least one passage: end the sentence that draws on it with its id in brackets, e.g. [P1].',
    ])
  })

  it('requires a rationale on goals and a marker in the growth summary when there are passages', () => {
    const r = checkArea({ ...goodArea, growthSummary: part('You can build further strength in this area by X.'), shortTermGoal: { text: 'Do it [P1].' } }, ids, true)
    expect(r.problems).toEqual([
      'growthSummary must cite at least one passage: end the sentence that draws on it with its id in brackets, e.g. [P1].',
      'shortTermGoal.rationale is empty: say what the cited sources show and why it applies.',
    ])
  })

  it('flags missing fields, empty text and non-objects', () => {
    expect(checkArea(null, ids, true).problems[0]).toBe('The reply was not a JSON object.')
    const r = checkArea({ strengthsSummary: part('  [P1] ') }, ids, true)
    expect(r.problems).toEqual(expect.arrayContaining(['strengthsSummary.text is empty.', 'growthSummary is missing.', 'shortTermGoal is missing.']))
  })

  it('ignores goals when none were asked for', () => {
    const r = checkArea({ strengthsSummary: goodArea.strengthsSummary, growthSummary: part('Grow.') }, [], false)
    expect(r.problems).toEqual([])
    expect(r.value.shortTermGoal).toBeNull()
  })

  it('requires a sentence that names a source to cite it in that sentence', () => {
    const refs = [{ id: 'P1', label: 'Evans et al. (2024)' }, { id: 'P2', label: 'Evans et al. (2024)' }, { id: 'P3', label: 'Miller (2025)' }]
    const named = (text: string) => checkArea({ ...goodArea, growthSummary: part(text) }, refs, true).problems
    // Cited, but at the end of the paragraph rather than in the naming sentence.
    expect(named('You can build further strength in this area by using MAIHDA. Evans et al. (2024) describe it. It compares groups [P1].')).toEqual([
      'growthSummary: the sentence naming Evans et al. (2024) must end with its id (P1 or P2): "Evans et al. (2024) describe it.…" ' +
        'Credit Evans et al. (2024) only with what its passages say; if the point comes from another passage, name that passage\'s source instead.',
    ])
    // Either passage from the same source will do.
    expect(named('You can build further strength in this area by using MAIHDA, as Evans et al. (2024) describe [P2].')).toEqual([])
  })

  it('flags a named source that is not among the passages', () => {
    // P3 too: the base reply's longer-term goal cites P1 and P3.
    const refs = [
      { id: 'P1', label: 'Albright et al. (2026)' },
      { id: 'P2', label: 'Williams-Baron & Saperstein (2026)' },
      { id: 'P3', label: 'Albright et al. (2026)' },
    ]
    const named = (text: string) => checkArea({ ...goodArea, growthSummary: part(text) }, refs, true).problems
    // The training comes from Albright et al., but the text credits a guide it wasn't given.
    expect(named('The NSERC (n.d.) guide recommends this training for hiring committee members [P1].')).toEqual([
      'growthSummary names NSERC (n.d.), which is not among the passages supplied. Name only the sources of the passages you cite, and credit each only with what its passages say.',
    ])
    // Sources that were supplied are fine, including hyphenated and two-author names.
    expect(named('As Albright et al. (2026) report, hiring committees complete a module [P1].')).toEqual([])
    expect(named('Williams-Baron & Saperstein (2026) describe this [P2].')).toEqual([])
    // An organisation author is matched on any part of its name.
    const org = ['P1', 'P2', 'P3'].map((id) => ({ id, label: 'Social Sciences and Humanities Research Council (2021)' }))
    const orgPart = { ...goodArea, growthSummary: part('The Research Council (2021) guide sets this out [P1].') }
    expect(checkArea(orgPart, org, true).problems).toEqual([])
  })

  it('splits sentences without breaking at "et al." or initials', () => {
    expect(sentences('As Evans et al. (2024) show [P1]. Then A. Miller notes e.g. Different things. Done.')).toEqual([
      'As Evans et al. (2024) show [P1].',
      'Then A. Miller notes e.g. Different things.',
      'Done.',
    ])
  })

  it('normalizes markers: parentheses, adjacent brackets, and markers after the full stop', () => {
    expect(normalizeMarkers('A finding (P1,P3). Another. [P2] Done [P1][P2] .')).toBe('A finding [P1, P3]. Another [P2]. Done [P1, P2].')
    expect(stripMarkers('A finding [P1, P3]. Done [P2].')).toBe('A finding. Done.')
    expect(markerIds('A [P1, P3]. B [P2].')).toEqual(['P1', 'P3', 'P2'])
    expect(filterMarkers('A [P1, P9]. B [P9].', new Set(['P1']))).toBe('A [P1]. B.')
  })

  it('salvage removes invalid markers from summaries and drops goals that still fail', () => {
    const reply = { ...goodArea, growthSummary: part('You can build further strength in this area by X [P2, P7].'), shortTermGoal: { text: 'Do a thing.', rationale: 'Because [P9].' } }
    const s = salvageArea(checkArea(reply, ids, true), ids)
    expect(s.value.growthSummary?.text).toBe('You can build further strength in this area by X [P2].')
    expect(s.value.shortTermGoal).toBeNull()
    expect(s.value.longerTermGoal?.citations).toEqual(['P1', 'P3'])
    expect(s.dropped).toEqual([
      'growthSummary: removed invalid citations P7',
      'shortTermGoal: shortTermGoal cites P9, which is not among the passages supplied.',
    ])
  })

  it('salvage keeps a summary that still lacks a citation, noting why', () => {
    const s = salvageArea(checkArea({ ...goodArea, growthSummary: part('You can build further strength in this area by X.') }, ids, true), ids)
    expect(s.value.growthSummary?.text).toMatch(/^You can build/)
    expect(s.dropped[0]).toMatch(/^growthSummary: kept despite: growthSummary must cite/)
  })

  describe('source counts (prompt v4)', () => {
    // Six passages from five works: P1 and P2 come from the same document.
    const refs = [
      { id: 'P1', documentId: 10 }, { id: 'P2', documentId: 10 }, { id: 'P3', documentId: 11 },
      { id: 'P4', documentId: 12 }, { id: 'P5', documentId: 13 }, { id: 'P6', documentId: 14 },
    ]
    const v4 = { sources: SOURCE_RULES_V4, strengthsMode: 'strengths' as const }
    const good = {
      strengthsSummary: part('You are designing more inclusive research by piloting. Piloting matters [P1, P3].'),
      growthSummary: part('You can build further strength in this area by planning breaks. Choice helps [P3]. Pacing too [P4].'),
      shortTermGoal: { text: 'Pilot your guide.', rationale: 'Pilots catch wording [P1]. Community review helps [P5].' },
      longerTermGoal: { text: 'Build a design group.', rationale: 'Shared decisions [P4, P6].' },
    }

    it('turns on from prompt v4', () => {
      expect(sourceRulesFor('v3')).toBeUndefined()
      expect(sourceRulesFor('v4')).toBe(SOURCE_RULES_V4)
      expect(sourceRulesFor('v12')).toBe(SOURCE_RULES_V4)
    })

    it('counts works, not passages', () => {
      expect(countSources(['P1', 'P2'], refs)).toBe(1)
      expect(countSources(['P1', 'P2', 'P3', 'P9'], refs)).toBe(2)
    })

    it('accepts summaries citing 2–5 works and goals citing 2 or more', () => {
      expect(checkArea(good, refs, true, v4).problems).toEqual([])
    })

    it('asks for a second work when a part cites one (two passages of one work count once)', () => {
      const r = checkArea({ ...good, strengthsSummary: part('You are designing more inclusive research by piloting [P1, P2].'), shortTermGoal: { text: 'Pilot.', rationale: 'Pilots help [P3].' } }, refs, true, v4)
      expect(r.problems).toEqual([
        'strengthsSummary draws on 1 different source; draw on at least 2 different sources (passages from different works), citing each inline.',
        'shortTermGoal draws on 1 different source; draw on at least 2 different sources (passages from different works), citing each inline.',
      ])
    })

    it('caps summaries at five works', () => {
      const six = [...refs, { id: 'P7', documentId: 15 }]
      const r = checkArea({ ...good, growthSummary: part('You can build further strength in this area by X [P1, P3, P4, P5, P6, P7].') }, six, true, v4)
      expect(r.problems).toEqual(['growthSummary draws on 6 different sources; use at most 5.'])
    })

    it('asks only for as many works as were supplied', () => {
      const oneWork = [{ id: 'P1', documentId: 10 }, { id: 'P2', documentId: 10 }]
      const reply = {
        strengthsSummary: part('You are designing more inclusive research by piloting [P1].'),
        growthSummary: part('You can build further strength in this area by X [P2].'),
        shortTermGoal: { text: 'Pilot.', rationale: 'Pilots help [P1].' },
        longerTermGoal: { text: 'Grow.', rationale: 'Growth helps [P2].' },
      }
      expect(checkArea(reply, oneWork, true, v4).problems).toEqual([])
    })

    it('needs no strengths citations in "encourage" mode, and no counts without the v4 rules', () => {
      const plain = { ...good, strengthsSummary: part('You are designing more inclusive research by reflecting.') }
      expect(checkArea(plain, refs, true, { ...v4, strengthsMode: 'encourage' }).problems).toEqual([])
      expect(checkArea({ ...plain, shortTermGoal: { text: 'Pilot.', rationale: 'Pilots help [P3].' } }, refs, true).problems).toEqual([])
    })

    it('salvage keeps a goal citing too few works, but still drops one citing none', () => {
      const reply = { ...good, shortTermGoal: { text: 'Pilot.', rationale: 'Pilots help [P3].' }, longerTermGoal: { text: 'Grow.', rationale: 'Because.' } }
      const s = salvageArea(checkArea(reply, refs, true, v4), refs)
      expect(s.value.shortTermGoal?.citations).toEqual(['P3'])
      expect(s.value.longerTermGoal).toBeNull()
      expect(s.dropped).toEqual([
        'shortTermGoal: kept despite: shortTermGoal draws on 1 different source; draw on at least 2 different sources (passages from different works), citing each inline.',
        'longerTermGoal: longerTermGoal must cite at least one passage: end the sentence that draws on it with its id in brackets, e.g. [P1].',
      ])
    })
  })

  it('checks 2–3 strategies, each cited inline, and salvage keeps at most three valid ones', () => {
    expect(checkPriority({ strategies: [part('A [P1].'), part('B [P2].')] }, ids).problems).toEqual([])
    expect(checkPriority({ strategies: [part('A [P1].')] }, ids).problems).toEqual(['Give 2 or 3 strategies (got 1).'])
    const four = { strategies: [part('A [P1].'), part('B.'), part('C [P2].'), part('D [P3].'), part('E [P1].')] }
    const s = salvagePriority(checkPriority(four, ids))
    expect(s.value.strategies.map((x) => x.text)).toEqual(['A [P1].', 'C [P2].', 'D [P3].'])
    expect(s.dropped[1]).toBe('strategies[4]: more than 3')
  })
})

describe('source labels', () => {
  it('formats author-year labels from the library\'s author lists', () => {
    expect(sourceLabel('Evans, Clare R.; Leckie, George; Subramanian, S.V.', 2024)).toBe('Evans et al. (2024)')
    expect(sourceLabel('Silva, Tony; Evans, Clare R.', 2020)).toBe('Silva and Evans (2020)')
    expect(sourceLabel('Burke Reifman, Jennifer', 2026)).toBe('Burke Reifman (2026)')
    expect(sourceLabel('NSERC', null)).toBe('NSERC (n.d.)')
    expect(sourceLabel(null, 2020)).toBeUndefined()
  })
})

describe('passage selection', () => {
  const c = (chunkId: number, documentId: number, score: number) => ({ chunkId, documentId, score })
  const base = { max: 8, perDocument: 2, minScore: 0.2, usedElsewhere: new Set<number>(), repeatPenalty: 0.85 }

  it('keeps at most two passages per document, best first, up to the maximum', () => {
    const out = selectPassages([c(1, 10, 0.9), c(2, 10, 0.8), c(3, 10, 0.7), c(4, 11, 0.6)], { ...base, max: 3 })
    expect(out.map((p) => p.chunkId)).toEqual([1, 2, 4])
  })

  it('drops passages below the threshold even if fewer than the maximum remain', () => {
    expect(selectPassages([c(1, 10, 0.5), c(2, 11, 0.19)], base).map((p) => p.chunkId)).toEqual([1])
    expect(selectPassages([c(1, 10, 0.1)], base)).toEqual([])
  })

  it('penalizes documents used elsewhere in the report, without changing the threshold test', () => {
    const out = selectPassages([c(1, 10, 0.5), c(2, 11, 0.45), c(3, 12, 0.21)], { ...base, usedElsewhere: new Set([10, 12]) })
    expect(out.map((p) => p.chunkId)).toEqual([2, 1, 3])
    expect(out[1]!.adjusted).toBeCloseTo(0.425)
  })

  it('ignores duplicate chunks', () => {
    expect(selectPassages([c(1, 10, 0.5), c(1, 10, 0.4)], base)).toHaveLength(1)
  })
})

describe('rendering', () => {
  const content: ReportContent = {
    ...emptyContent(),
    areas: {
      team: {
        growthMode: 'improve',
        strengthsMode: 'strengths',
        strengthsSummary: { text: 'Strong.', chunkIds: [] },
        growthSummary: { text: 'Grow. As shown [[chunk:102]].', chunkIds: [102] },
        shortTermGoal: { text: 'Goal A.', chunkIds: [101, 999], rationale: 'Because [[chunk:101,999]].' },
        longerTermGoal: { text: 'Goal B.', chunkIds: [102, 101] },
      },
      design: {
        growthMode: 'stretch',
        strengthsMode: 'encourage',
        strengthsSummary: null,
        growthSummary: { text: 'Stretch.', chunkIds: [103] },
        shortTermGoal: null,
        longerTermGoal: null,
      },
    },
    priorities: { grants: { strategies: [{ text: 'Strategy.', chunkIds: [104] }] } },
    passages: {
      '101': { documentId: 1, page: 2 },
      '102': { documentId: 2, page: null },
      '103': { documentId: 1, page: 5 },
      '104': { documentId: 3, page: 1 },
    },
    references: {
      '1': { documentId: 1, title: 'One', authors: 'A', year: 2020, doi: '10.1/x', url: null, type: 'pdf' },
      '2': { documentId: 2, title: 'Two', authors: null, year: null, doi: null, url: 'https://e.org/2', type: 'web' },
      '3': { documentId: 3, title: 'Three', authors: 'C', year: 2021, doi: null, url: null, type: 'pdf' },
    },
  }

  it('numbers references by first appearance (goals table first), one per document, citing in place', () => {
    const v = renderFeedback(content)
    expect(v.goals.map((g) => g.key)).toEqual(['team'])
    // Inline marker: the citation sits where it was written; unknown chunk 999 skipped.
    expect(v.goals[0]!.shortTerm).toEqual({
      text: 'Goal A.', parts: ['Goal A.'], refs: [1], rationale: 'Because.', rationaleParts: ['Because', { refs: [1] }, '.'],
    })
    // An older report without markers: citations after the text.
    expect(v.goals[0]!.longerTerm).toEqual({ text: 'Goal B.', parts: ['Goal B.', { refs: [1, 2] }], refs: [1, 2] })
    expect(v.areas.team!.growth).toEqual({ text: 'Grow. As shown.', parts: ['Grow. As shown', { refs: [2] }, '.'], refs: [2] })
    expect(partsToString(v.areas.team!.growth!.parts)).toBe('Grow. As shown [2].')
    expect(v.areas.design!.growth!.refs).toEqual([1]) // same document, same number
    expect(v.areas.design!.strengths).toBeNull()
    expect(v.priorities[0]!.strategies[0]!.refs).toEqual([3])
    expect(v.references.map((r) => [r.n, r.title, r.href])).toEqual([
      [1, 'One', 'https://doi.org/10.1/x'],
      [2, 'Two', 'https://e.org/2'],
      [3, 'Three', null],
    ])
  })

  it('builds reference links from DOIs or URLs only', () => {
    expect(referenceHref({ doi: 'https://doi.org/10.2/y', url: null })).toBe('https://doi.org/10.2/y')
    expect(referenceHref({ doi: null, url: 'javascript:alert(1)' })).toBeNull()
  })
})

describe('schemas', () => {
  it('hold text (citations are inline), goals with a rationale, and no goals without passages', () => {
    const s = areaSchema(['P1', 'P2']) as { required: string[]; properties: Record<string, { required: string[] }> }
    expect(s.required).toEqual(['strengthsSummary', 'growthSummary', 'shortTermGoal', 'longerTermGoal'])
    expect(s.properties.shortTermGoal!.required).toEqual(['text', 'rationale'])
    expect(JSON.stringify(s)).not.toMatch(/citations/)
    expect((areaSchema([]) as { required: string[] }).required).toEqual(['strengthsSummary', 'growthSummary'])
    expect(JSON.stringify(prioritySchema(['P1']))).not.toMatch(/minItems|maxItems|minLength/)
  })
})

const item = (label: string, text: string, value: string): ItemScore => ({
  answerKey: label, questionKey: 'II.1', itemKey: null, label, text, citations: [], value, points: Number(value) || null,
})

describe('prompts', () => {
  it('parses blocks and ignores editor notes', () => {
    expect(parsePromptFile('notes\n## a\nhello\n\n## b\nworld {{x}}\n')).toEqual({ a: 'hello', b: 'world {{x}}' })
  })

  it('refuses unfilled placeholders', () => {
    expect(() => fill('Hi {{name}} {{missing}}', { name: 'x' })).toThrow(/missing/)
    expect(fill('A {{x}}', { x: '{{y}}' })).toBe('A {{y}}') // values are not re-scanned
  })

  it('builds the area prompt from the v1 file with the area stem and the right blocks', () => {
    const p = buildAreaPrompt({
      sectionKey: 'team', areaName: 'Team and Environment', band: 'emerging',
      strengthItems: [item('Recruitment', 'I post opportunities broadly', '4')],
      growthItems: [item('Mentorship', 'I use individual development plans', '1')],
      growthMode: 'improve', withGoals: true,
    }, loadPrompt('area', 'v1'))
    expect(p.strengthsMode).toBe('strengths')
    expect(p.system).toMatch(/non-evaluative/)
    expect(p.user).toContain(STRENGTH_STEMS.team)
    expect(p.user).toContain('The researcher\'s level in this area: Emerging')
    expect(p.user).toContain('- Mentorship: I use individual development plans (answer: I don’t do this currently)')
    expect(p.user).toContain('"shortTermGoal"')
    expect(p.user).not.toMatch(/\{\{|stretch/i)
  })

  it('uses the encouraging and stretch blocks, and no goals without passages', () => {
    const p = buildAreaPrompt({
      sectionKey: 'data', areaName: 'Data and Analysis', band: 'leading', strengthItems: [],
      growthItems: [item('Disaggregation', 'I disaggregate data', '4')], growthMode: 'stretch', withGoals: false,
    }, loadPrompt('area', 'v1'))
    expect(p.strengthsMode).toBe('encourage')
    expect(p.user).toMatch(/meaningful first step/)
    expect(p.user).toMatch(/from consistent practice to leading or innovating/)
    expect(p.user).toMatch(/Do not write goals/)
  })

  it('v3 asks for named sources cited inline, rationales and a cited growth paragraph', () => {
    const p = buildAreaPrompt({
      sectionKey: 'data', areaName: 'Data and Analysis', band: 'progressing',
      strengthItems: [item('Disaggregation', 'I disaggregate data', '4')],
      growthItems: [item('Intersectionality', 'I apply an intersectional lens', '2')], growthMode: 'improve', withGoals: true,
    }, loadPrompt('area', 'v3'))
    expect(p.system).toMatch(/label exactly as it appears in the passage header/)
    expect(p.system).toMatch(/end every sentence that draws on a passage with that passage's id in square brackets/)
    expect(p.system).toMatch(/at most two sources/)
    expect(p.user).toContain(STRENGTH_STEMS.data)
    expect(p.user).toMatch(/"rationale"/)
    expect(p.user).toMatch(/Cite inline; at least one sentence must cite a passage/)
    expect(p.user).not.toMatch(/\{\{/)
    const pri = buildPriorityPrompt({ areaName: 'Data and Analysis', band: 'progressing', focusItems: [], areaQuestions: [], givenGoals: ['Use MAIHDA.'] }, loadPrompt('priority'))
    expect(pri.user).toContain('- Use MAIHDA.')
  })

  it('v4 (the default) asks for 2–5 different sources per summary and at least two per goal', () => {
    expect(promptVersion()).toBe('v4')
    const p = buildAreaPrompt({
      sectionKey: 'data', areaName: 'Data and Analysis', band: 'progressing',
      strengthItems: [item('Disaggregation', 'I disaggregate data', '4')],
      growthItems: [item('Intersectionality', 'I apply an intersectional lens', '2')], growthMode: 'improve', withGoals: true,
    }, loadPrompt('area'))
    expect(p.system).toMatch(/two passages from the same work count as one source/)
    expect(p.system).not.toMatch(/at most two sources/)
    expect(p.user).toMatch(/strengthsSummary[^\n]*two to five different sources/)
    expect(p.user).toMatch(/growthSummary[^\n]*two to five different sources/)
    expect(p.user).toMatch(/at least two different sources/)
    expect(p.user).not.toMatch(/\{\{/)
  })

  it('builds the priority prompt, including for an area that was not assessed', () => {
    const p = buildPriorityPrompt({ areaName: 'Dissemination', band: null, focusItems: [], areaQuestions: ['Open access: I publish open access'], givenGoals: [] }, loadPrompt('priority', 'v1'))
    expect(p.user).toMatch(/not assessed/)
    expect(p.user).toContain('- Open access: I publish open access')
    expect(p.user).toMatch(/two or three distinct strategies/)
  })
})

describe('report state', () => {
  it('treats a long-running generation as failed', () => {
    const now = Date.parse('2026-12-07T12:00:00Z')
    expect(reportState(null)).toBe('none')
    expect(reportState({ status: 'queued', startedAt: null }, now)).toBe('pending')
    expect(reportState({ status: 'generating', startedAt: '2026-12-07T11:58:00Z' }, now)).toBe('pending')
    expect(reportState({ status: 'generating', startedAt: '2026-12-07T11:40:00Z' }, now)).toBe('failed')
    expect(reportState({ status: 'ready', startedAt: null }, now)).toBe('ready')
  })
})

describe('Cohere wrapper (rerank, generate)', () => {
  const saved = { ...process.env }
  afterEach(() => {
    process.env = { ...saved }
  })
  const capture = (reply: unknown) => {
    const calls: { url: string; body: Record<string, unknown> }[] = []
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) })
      return new Response(JSON.stringify(reply), { status: 200 })
    }) as unknown as typeof fetch
    return { calls, fetchImpl }
  }

  it('sends rerank requests in the v2 shape and returns scored indexes', async () => {
    process.env.COHERE_API_KEY = 'k'
    delete process.env.AI_PROVIDER
    const { calls, fetchImpl } = capture({ results: [{ index: 1, relevance_score: 0.8 }, { index: 7, relevance_score: 0.5 }] })
    const r = await rerank('q', ['a', 'b'], 5, { fetchImpl })
    expect(calls[0]!.url).toBe('https://api.cohere.com/v2/rerank')
    expect(calls[0]!.body).toEqual({ model: 'rerank-v5.0-fast', query: 'q', documents: ['a', 'b'], top_n: 2 })
    expect(r.results).toEqual([{ index: 1, score: 0.8 }]) // out-of-range index dropped
  })

  it('sends JSON-schema generation with passages in the message, not Cohere documents', async () => {
    process.env.COHERE_API_KEY = 'k'
    process.env.COHERE_CHAT_MODEL = 'command-r-08-2024'
    const { calls, fetchImpl } = capture({
      finish_reason: 'COMPLETE',
      message: { content: [{ type: 'text', text: '```json\n{"a":1}\n```' }] },
      usage: { billed_units: { input_tokens: 10, output_tokens: 2 } },
    })
    const r = await generate(
      { system: 'S', messages: [{ role: 'user', content: 'U' }], documents: [{ id: 'P1', text: 'passage', title: 'T' }], jsonSchema: { type: 'object' } },
      { fetchImpl },
    )
    const body = calls[0]!.body as { model: string; messages: { role: string; content: string }[]; response_format: unknown; documents?: unknown }
    expect(body.model).toBe('command-r-08-2024')
    expect(body.documents).toBeUndefined()
    expect(body.response_format).toEqual({ type: 'json_object', schema: { type: 'object' } })
    expect(body.messages[0]).toEqual({ role: 'system', content: 'S' })
    expect(body.messages[1]!.content).toBe('U\n\n<passages>\n[P1] T\npassage\n</passages>')
    expect(r.json).toEqual({ a: 1 })
    expect(r.usage).toEqual({ inputTokens: 10, outputTokens: 2 })
  })

  it('stand-in generation fills a schema with valid citations', () => {
    const json = JSON.parse(standinGenerate({ jsonSchema: areaSchema(['P1', 'P2', 'P3']), documents: [{ id: 'P1', text: 'one two' }] }))
    expect(checkArea(json, ['P1', 'P2', 'P3'], true).problems).toEqual([])
    expect(json.shortTermGoal.rationale).toMatch(/\[P1\]\.$/)
    const pri = JSON.parse(standinGenerate({ jsonSchema: prioritySchema(['P1']), documents: [{ id: 'P1', text: 'x' }] }))
    expect(checkPriority(pri, ['P1']).problems).toEqual([])
  })
})
