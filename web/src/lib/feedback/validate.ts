/**
 * Checks a generation reply before anything is stored.
 *
 * Citations are inline (prompt v3+): the model ends each sentence that draws on a passage
 * with its id in brackets, "…heterogeneity [P2]." or "[P1, P3]". The ids in those markers are
 * the part's citations. Rules:
 *  - every marker id must be a passage supplied;
 *  - goals and strategies need at least one marker, and goals a rationale;
 *  - when there are passages, the growth summary needs at least one marker;
 *  - a sentence that names a source by its label (e.g. "Evans et al. (2024)") must carry a
 *    marker for that source in the same sentence;
 *  - from prompt v4 (`SourceRules`): the strengths and growth summaries draw on 2–5 different
 *    sources and each goal on at least 2. A source is a work (document): two passages from the
 *    same work count once. When fewer works were supplied, the minimum is what's available.
 * A failing reply is retried once (generate.ts); if the retry fails too, `salvage*` keeps
 * what is valid (removing bad markers) and drops the rest, recording what was dropped.
 */

/** `text` and `rationale` keep their [P1] markers; `citations` lists every valid id used. */
export type RawCited = { text: string; citations: string[]; rationale?: string }
export type AreaReply = {
  strengthsSummary: RawCited | null
  growthSummary: RawCited | null
  shortTermGoal: RawCited | null
  longerTermGoal: RawCited | null
}
export type PriorityReply = { strategies: RawCited[] }

export type Checked<T> = { value: T; problems: string[]; dropped: string[] }

/**
 * A passage as validation needs it: its id and, optionally, the label the text may use and
 * the document it comes from (for counting different sources).
 */
export type PassageRef = { id: string; label?: string; documentId?: number }

/** How many different sources (works) each part draws on. Prompt v4+; earlier versions: none. */
export type SourceRules = { summaryMin: number; summaryMax: number; goalMin: number }
export const SOURCE_RULES_V4: SourceRules = { summaryMin: 2, summaryMax: 5, goalMin: 2 }

/** Source-count rules for a prompt version ("v4", "v5"…): from v4 on; none before. */
export function sourceRulesFor(version: string): SourceRules | undefined {
  const n = Number(version.match(/^v(\d+)/)?.[1])
  return Number.isFinite(n) && n >= 4 ? SOURCE_RULES_V4 : undefined
}

/** One key per work: the document, else the label, else the passage itself. */
const sourceKey = (p: PassageRef) => (p.documentId != null ? `d${p.documentId}` : p.label ? `l${p.label}` : `p${p.id}`)

/** Different sources among the cited ids. */
export function countSources(citedIds: string[], passages: PassageRef[]): number {
  const byId = new Map(passages.map((p) => [p.id, p]))
  return new Set(citedIds.map((id) => byId.get(id)).filter((p): p is PassageRef => !!p).map(sourceKey)).size
}

/** Words used in source-count problems, so salvage can tell them from hard failures. */
const SOURCE_PROBLEM = 'different source'

const MAX_TEXT = 1600
export const MIN_STRATEGIES = 2
export const MAX_STRATEGIES = 3

/** [P1], [P1, P3], [P1; P3], (P2): one marker. */
export const MARKER = /[[(]\s*(P\d+(?:\s*[,;]\s*P\d+)*)\s*[\])]/g

/**
 * Normalizes markers and spacing: "(P1,P3)" → "[P1, P3]", "[P1][P2]" → "[P1, P2]", and a marker
 * placed after the full stop moves before it ("sentence. [P1]" → "sentence [P1].").
 */
export function normalizeMarkers(text: string): string {
  return text
    .replace(MARKER, (_, ids: string) => `[${ids.split(/\s*[,;]\s*/).join(', ')}]`)
    .replace(/\](\s*)\[(?=P\d)/g, ', ')
    .replace(/([.!?])\s*(\[P\d+(?:, P\d+)*\])/g, ' $2$1')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Text with every marker removed, for length checks and plain display. */
export const stripMarkers = (text: string) =>
  text.replace(MARKER, '').replace(/\s+([.,;:!?])/g, '$1').replace(/\s+/g, ' ').trim()

/** Removes citation markers from the text (used for plain text and older reports). */
export const cleanText = stripMarkers

export const markerIds = (text: string) =>
  [...text.matchAll(MARKER)].flatMap((m) => m[1]!.split(/\s*[,;]\s*/))

/** Removes ids not in `keep` from markers, dropping markers left empty. */
export function filterMarkers(text: string, keep: Set<string>): string {
  return normalizeMarkers(
    text.replace(MARKER, (_, ids: string) => {
      const kept = ids.split(/\s*[,;]\s*/).filter((id) => keep.has(id))
      return kept.length ? `[${kept.join(', ')}]` : ''
    }),
  )
}

/** Words ending in a full stop that don't end a sentence ("Evans et al. (2024)", "e.g.", "A. Miller"). */
const ABBREVIATION = /(?:\bet al|\be\.g|\bi\.e|\betc|\bvs|\bcf|\bpp?|\bNo|\bDr|\b[A-Z])\.$/

/** Splits text into sentences, keeping each sentence's trailing marker. */
export function sentences(text: string): string[] {
  const out: string[] = []
  for (const piece of text.split(/(?<=[.!?])\s+(?=[A-Z"“])/)) {
    if (out.length && ABBREVIATION.test(out[out.length - 1]!)) out[out.length - 1] += ` ${piece}`
    else out.push(piece)
  }
  return out
}

/** "Evans et al. (2024)" → "Evans" (the part a model reliably reproduces). */
const labelKey = (label: string) => label.split(/\s+(?:et al\.|and|&|\()/)[0]!.trim()

/**
 * In-text author–date mentions: "Evans et al. (2024)", "Smith and Jones (2020)",
 * "Williams-Baron & Saperstein (2026)", "NSERC (n.d.)", "Smith et al. (2025a)".
 */
const NAMED_SOURCE =
  /\b[A-Z][\p{L}'’-]+(?:\s+(?:et al\.|and|&)(?:\s+[A-Z][\p{L}'’-]+)?)?\s+\((?:n\.d\.|\d{4}[a-z]?)\)/gu
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

type FieldCheck = { value: RawCited | null; problems: string[]; invalidIds: string[] }
type FieldRules = { needsCitation: boolean; needsRationale?: boolean; minSources?: number; maxSources?: number }

function checkCited(raw: unknown, field: string, passages: PassageRef[], rules: FieldRules): FieldCheck {
  if (!raw || typeof raw !== 'object')
    return { value: null, problems: [`${field} is missing.`], invalidIds: [] }
  const ids = new Set(passages.map((p) => p.id))
  const { text, rationale } = raw as { text?: unknown; rationale?: unknown }
  const problems: string[] = []
  const body = typeof text === 'string' ? normalizeMarkers(text) : ''
  const why = typeof rationale === 'string' ? normalizeMarkers(rationale) : ''
  if (!stripMarkers(body)) problems.push(`${field}.text is empty.`)
  else if (stripMarkers(body).length > MAX_TEXT)
    problems.push(`${field}.text is too long (${stripMarkers(body).length} characters; keep it under ${MAX_TEXT}).`)
  if (rules.needsRationale && !stripMarkers(why))
    problems.push(`${field}.rationale is empty: say what the cited sources show and why it applies.`)
  else if (stripMarkers(why).length > MAX_TEXT) problems.push(`${field}.rationale is too long.`)

  const used = [...markerIds(body), ...markerIds(why)]
  const invalidIds = [...new Set(used.filter((id) => !ids.has(id)))]
  if (invalidIds.length)
    problems.push(`${field} cites ${invalidIds.join(', ')}, which ${invalidIds.length > 1 ? 'are' : 'is'} not among the passages supplied.`)
  const valid = [...new Set(used.filter((id) => ids.has(id)))]
  if (rules.needsCitation && !valid.length && !invalidIds.length)
    problems.push(`${field} must cite at least one passage: end the sentence that draws on it with its id in brackets, e.g. [P1].`)

  // Different sources (works): at least the minimum, capped at what was supplied. Citing
  // nothing is caught above (when a citation is required); this asks for more when a part
  // cites some sources but fewer than asked.
  const available = new Set(passages.map(sourceKey)).size
  const need = Math.min(rules.minSources ?? 0, available)
  const sources = countSources(valid, passages)
  if (sources > 0 && sources < need)
    problems.push(
      `${field} draws on ${sources} ${SOURCE_PROBLEM}${sources === 1 ? '' : 's'}; draw on at least ${need} ${SOURCE_PROBLEM}s (passages from different works), citing each inline.`,
    )
  if (rules.maxSources != null && sources > rules.maxSources)
    problems.push(`${field} draws on ${sources} ${SOURCE_PROBLEM}s; use at most ${rules.maxSources}.`)

  // A sentence that names a source must cite it in that same sentence.
  for (const sentence of [...sentences(body), ...sentences(why)]) {
    const cited = new Set(markerIds(sentence))
    const named = new Set<string>()
    for (const p of passages) {
      if (!p.label || named.has(p.label)) continue
      const key = labelKey(p.label)
      if (key.length < 3 || !new RegExp(`\\b${escape(key)}\\b`).test(sentence)) continue
      named.add(p.label)
      const sameSource = passages.filter((q) => q.label === p.label).map((q) => q.id)
      if (!sameSource.some((id) => cited.has(id)))
        problems.push(
          `${field}: the sentence naming ${p.label} must end with its id (${sameSource.join(' or ')}): "${stripMarkers(sentence).slice(0, 80)}…" ` +
            `Credit ${p.label} only with what its passages say; if the point comes from another passage, name that passage's source instead.`,
        )
    }
  }

  // A source named in the text must be one of the passages supplied: otherwise the reader is
  // pointed at a work (or a citation) that doesn't support the point.
  // Compared by author name, without the date: a mention matches a passage if its name is
  // part of that passage's (so "Council (2020)" matches a multi-word organisation author).
  const nameOf = (label: string) => label.replace(/\s*\((?:n\.d\.|\d{4}[a-z]?)\)\s*$/, '').trim()
  const known = passages.filter((p) => p.label).map((p) => nameOf(p.label!))
  const unknown = new Set<string>()
  // Only when the passages carry labels (older callers pass bare ids).
  if (known.length)
    for (const m of `${stripMarkers(body)} ${stripMarkers(why)}`.matchAll(NAMED_SOURCE)) {
      if (!known.some((k) => k.includes(nameOf(m[0])))) unknown.add(m[0])
    }
  for (const name of unknown)
    problems.push(
      `${field} names ${name}, which is not among the passages supplied. Name only the sources of the passages you cite, and credit each only with what its passages say.`,
    )
  const value =
    stripMarkers(body).length > 0
      ? { text: body, citations: valid, ...(rules.needsRationale ? { rationale: why } : {}) }
      : null
  return { value, problems, invalidIds }
}

const asRefs = (passages: (string | PassageRef)[]): PassageRef[] =>
  passages.map((p) => (typeof p === 'string' ? { id: p } : p))

/**
 * Validates an area reply. `withGoals` is false when no passage cleared the relevance
 * threshold: goals are then not asked for and any returned are ignored.
 */
export function checkArea(
  json: unknown,
  passageList: (string | PassageRef)[],
  withGoals: boolean,
  options: {
    /** Source counts (prompt v4+); omit for earlier prompt versions. */
    sources?: SourceRules
    /** "encourage" (no practices rated 3+): the strengths opening needn't cite. */
    strengthsMode?: 'strengths' | 'encourage'
  } = {},
): Checked<AreaReply> & { fields: Record<keyof AreaReply, FieldCheck> } {
  const passages = asRefs(passageList)
  const obj = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>
  const problems: string[] = json && typeof json === 'object' ? [] : ['The reply was not a JSON object.']
  const none: FieldCheck = { value: null, problems: [], invalidIds: [] }
  const src = options.sources
  const strengthsCite = Boolean(src) && options.strengthsMode !== 'encourage' && passages.length > 0
  const summary = (needsCitation: boolean): FieldRules => ({
    needsCitation,
    ...(src ? { minSources: needsCitation ? src.summaryMin : 0, maxSources: src.summaryMax } : {}),
  })
  const goal: FieldRules = { needsCitation: true, needsRationale: true, ...(src ? { minSources: src.goalMin } : {}) }
  const fields = {
    strengthsSummary: checkCited(obj.strengthsSummary, 'strengthsSummary', passages, summary(strengthsCite)),
    growthSummary: checkCited(obj.growthSummary, 'growthSummary', passages, summary(passages.length > 0)),
    shortTermGoal: withGoals ? checkCited(obj.shortTermGoal, 'shortTermGoal', passages, goal) : none,
    longerTermGoal: withGoals ? checkCited(obj.longerTermGoal, 'longerTermGoal', passages, goal) : none,
  }
  for (const f of Object.values(fields)) problems.push(...f.problems)
  return {
    value: {
      strengthsSummary: fields.strengthsSummary.value,
      growthSummary: fields.growthSummary.value,
      shortTermGoal: fields.shortTermGoal.value,
      longerTermGoal: fields.longerTermGoal.value,
    },
    problems,
    dropped: [],
    fields,
  }
}

const withoutInvalid = (v: RawCited, ids: Set<string>): RawCited => ({
  ...v,
  text: filterMarkers(v.text, ids),
  ...(v.rationale != null ? { rationale: filterMarkers(v.rationale, ids) } : {}),
})

/**
 * After the retry: keeps summaries (invalid markers removed, even if a rule such as "growth
 * must cite" still fails) and goals with no problems; drops the rest. A goal whose only
 * problem is citing fewer different sources than asked is kept, with a note: one well-cited
 * goal is better than none.
 */
export function salvageArea(checked: ReturnType<typeof checkArea>, passageList: (string | PassageRef)[] = []): Checked<AreaReply> {
  const ids = new Set(asRefs(passageList).map((p) => p.id))
  const dropped: string[] = []
  const value = { ...checked.value }
  for (const key of ['strengthsSummary', 'growthSummary'] as const) {
    const f = checked.fields[key]
    if (!f.value) dropped.push(`${key}: no usable text`)
    else {
      if (f.invalidIds.length) {
        value[key] = withoutInvalid(f.value, ids)
        dropped.push(`${key}: removed invalid citations ${f.invalidIds.join(', ')}`)
      }
      const other = f.problems.filter((p) => !/not among the passages/.test(p))
      if (other.length) dropped.push(`${key}: kept despite: ${other.join(' ')}`)
    }
  }
  for (const key of ['shortTermGoal', 'longerTermGoal'] as const) {
    const f = checked.fields[key]
    const hard = f.problems.filter((p) => !p.includes(SOURCE_PROBLEM))
    if (hard.length) {
      dropped.push(`${key}: ${f.problems.join(' ')}`)
      value[key] = null
    } else if (f.problems.length) {
      dropped.push(`${key}: kept despite: ${f.problems.join(' ')}`)
    }
  }
  return { value, problems: checked.problems, dropped }
}

export function checkPriority(
  json: unknown,
  passageList: (string | PassageRef)[],
): Checked<PriorityReply> & { checks: FieldCheck[] } {
  const passages = asRefs(passageList)
  const list = json && typeof json === 'object' ? (json as { strategies?: unknown }).strategies : undefined
  if (!Array.isArray(list))
    return { value: { strategies: [] }, problems: ['strategies is missing.'], dropped: [], checks: [] }
  const checks = list.map((s, i) => checkCited(s, `strategies[${i}]`, passages, { needsCitation: true }))
  const problems = checks.flatMap((c) => c.problems)
  if (list.length < MIN_STRATEGIES || list.length > MAX_STRATEGIES)
    problems.push(`Give ${MIN_STRATEGIES} or ${MAX_STRATEGIES} strategies (got ${list.length}).`)
  return {
    value: { strategies: checks.map((c) => c.value).filter((v): v is RawCited => v != null) },
    problems,
    dropped: [],
    checks,
  }
}

/** Keeps up to three valid strategies; drops the rest. */
export function salvagePriority(checked: ReturnType<typeof checkPriority>): Checked<PriorityReply> {
  const dropped: string[] = []
  const keep: RawCited[] = []
  checked.checks.forEach((c, i) => {
    if (c.problems.length || !c.value) dropped.push(`strategies[${i}]: ${c.problems.join(' ') || 'no usable text'}`)
    else if (keep.length < MAX_STRATEGIES) keep.push(c.value)
    else dropped.push(`strategies[${i}]: more than ${MAX_STRATEGIES}`)
  })
  return { value: { strategies: keep }, problems: checked.problems, dropped }
}
