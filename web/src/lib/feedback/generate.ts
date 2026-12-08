/**
 * Generates and stores the AI feedback for one submitted response (Build Plan, "AI feedback"):
 *
 *  1. Load the stored scores: each assessed area's band, strength items and growth items.
 *  2. Retrieve and rerank candidate passages per area (retrieve.ts), and for VII.1 priority
 *     areas that weren't assessed.
 *  3. Select each call's passages across the whole report (select.ts): threshold, at most 2
 *     per document, a penalty for documents another area already uses.
 *  4. One generation call per area (in parallel), then one per priority area, each returning
 *     JSON validated against the passages supplied; one retry, then invalid items dropped.
 *  5. Store the report with models, prompt version, passages and a reference snapshot.
 *
 * Cohere only ever receives practice texts, answers, bands, area names and library passages:
 * no usernames, account or response ids.
 */
import type { Payload } from 'payload'

import { AiError, embeddingModel, generate, generationModel, rerankModel, type GenerateResult } from '@/lib/ai'
import { AREA_KEYS, type AreaKey, type Institution } from '@/lib/library/rows'
import { SECTION_NAMES, type Band, type ItemScore } from '@/lib/scoring'
import { computeAndStoreScores, getScoresFor } from '@/lib/scoring/store'
import { loadAnswers } from '@/lib/survey/responses'
import { loadSurveyTree } from '@/lib/survey/versions'

import { buildAreaPrompt, buildPriorityPrompt, promptVersion, RETRY_MESSAGE } from './prompts'
import { embedQueries } from '@/lib/rag/search'

import { areaQueries, loadLibraryDocs, retrieveForArea, type Ranked } from './retrieve'
import { areaSchema, prioritySchema } from './schema'
import { selectPassages } from './select'
import { sourceLabel } from './labels'
import { getReportFor } from './store'
import {
  emptyContent,
  type AreaFeedback,
  type CallRecord,
  type CitedText,
  type PassageRecord,
  type ReportContent,
} from './types'
import { checkArea, checkPriority, MARKER, salvageArea, salvagePriority, sourceRulesFor, type RawCited } from './validate'

const num = (name: string, fallback: number) => {
  const n = Number(process.env[name])
  return Number.isFinite(n) && process.env[name]?.trim() ? n : fallback
}

/** Tunables (environment variables), with the Build Plan's defaults. */
export const feedbackSettings = () => ({
  /** Passages given to each call. */
  maxPassages: num('FEEDBACK_MAX_PASSAGES', 8),
  perDocument: num('FEEDBACK_PER_DOCUMENT', 2),
  /** Minimum rerank relevance (0–1). Stand-in rerank scores run lower. */
  minRerankScore: num('RERANK_MIN_SCORE', rerankModel().startsWith('stand-in') ? 0.05 : 0.2),
  repeatPenalty: num('FEEDBACK_REPEAT_PENALTY', 0.85),
  /** Generation calls at once (trial keys allow few calls per minute). */
  concurrency: Math.max(1, num('REPORT_CONCURRENCY', 3)),
  timeoutMs: num('REPORT_TIMEOUT_MS', 5 * 60_000),
  /** Growth items listed in the prompt (retrieval uses the first three). */
  promptGrowthItems: 5,
})

type AreaInput = {
  key: AreaKey
  name: string
  band: Band
  strengthItems: ItemScore[]
  growthItems: ItemScore[]
  growthMode: 'improve' | 'stretch'
}

type Stored = { items?: ItemScore[]; strengthItems?: string[]; growthItems?: string[]; growthMode?: 'improve' | 'stretch' | null }

const isArea = (key: string): key is AreaKey => (AREA_KEYS as readonly string[]).includes(key)

/** Runs `fn` over items with at most `limit` running at once, keeping order. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i]!)
      }
    }),
  )
  return out
}

const toPassageRecords = (selected: (Ranked & { adjusted: number })[]): PassageRecord[] =>
  selected.map((p, i) => ({
    id: `P${i + 1}`,
    chunkId: p.chunkId,
    documentId: p.documentId,
    title: p.document.title,
    label: sourceLabel(p.document.authors, p.document.year),
    page: p.page,
    text: p.text,
    vectorScore: p.vectorScore,
    rerankScore: Math.round(p.adjusted * 1000) / 1000,
    scope: p.scope,
  }))

/** The header the model sees: "Evans et al. (2024). A tutorial for … (p. 4)". */
const passageTitle = (p: PassageRecord) =>
  `${p.label ? `${p.label}. ` : ''}${p.title}${p.page != null ? ` (p. ${p.page})` : ''}`

type Usage = { input: number; output: number }

/** One generation with validation, a single retry, then salvage. */
async function callValidated<T>(
  request: { system: string; user: string; schema: Record<string, unknown>; passages: PassageRecord[] },
  check: (json: unknown) => { problems: string[] },
  salvage: (json: unknown) => { value: T; dropped: string[] },
  accept: (json: unknown) => T,
  usage: Usage,
  signal: AbortSignal,
): Promise<{ value: T; attempts: number; problems: string[]; dropped: string[] }> {
  const documents = request.passages.map((p) => ({ id: p.id, text: p.text, title: passageTitle(p) }))
  const track = (r: GenerateResult) => {
    usage.input += r.usage.inputTokens ?? 0
    usage.output += r.usage.outputTokens ?? 0
    return r
  }
  const first = track(
    await generate(
      { system: request.system, messages: [{ role: 'user', content: request.user }], documents, jsonSchema: request.schema },
      { signal },
    ),
  )
  const firstCheck = check(first.json)
  if (!firstCheck.problems.length) return { value: accept(first.json), attempts: 1, problems: [], dropped: [] }

  const second = track(
    await generate(
      {
        system: request.system,
        messages: [
          { role: 'user', content: request.user },
          { role: 'assistant', content: first.text || '(empty reply)' },
          { role: 'user', content: RETRY_MESSAGE(firstCheck.problems) },
        ],
        documents,
        jsonSchema: request.schema,
      },
      { signal },
    ),
  )
  const secondCheck = check(second.json)
  const problems = [...firstCheck.problems, ...secondCheck.problems.map((p) => `retry: ${p}`)]
  if (!secondCheck.problems.length) return { value: accept(second.json), attempts: 2, problems, dropped: [] }
  const salvaged = salvage(second.json)
  return { value: salvaged.value, attempts: 2, problems, dropped: salvaged.dropped }
}

/**
 * Stores a reply part: its [P1, P3] markers become chunk references ([[chunk:812,904]]) so the
 * citation stays at that point in the text, and chunkIds lists every passage cited.
 */
const toChunks = (raw: RawCited | null, passages: PassageRecord[]): CitedText | null => {
  if (!raw) return null
  const byId = new Map(passages.map((p) => [p.id, p.chunkId]))
  const swap = (t: string) =>
    t.replace(MARKER, (_, ids: string) => {
      const chunks = ids.split(/\s*[,;]\s*/).map((id) => byId.get(id)).filter((n): n is number => n != null)
      return chunks.length ? `[[chunk:${chunks.join(',')}]]` : ''
    })
  return {
    text: swap(raw.text),
    chunkIds: raw.citations.map((id) => byId.get(id)!).filter((n) => n != null),
    ...(raw.rationale ? { rationale: swap(raw.rationale) } : {}),
  }
}

export type GenerateOutcome = { status: 'ready' | 'failed' | 'skipped'; error?: string }

export async function generateReport(payload: Payload, responseId: number): Promise<GenerateOutcome> {
  const report = await getReportFor(payload, responseId)
  if (!report) return { status: 'skipped', error: 'No report record (the response was reset or deleted).' }
  if (report.status === 'ready') return { status: 'skipped', error: 'Already generated.' }

  const update = (data: Record<string, unknown>) =>
    payload.update({
      collection: 'reports',
      id: report.id,
      data,
      overrideAccess: true,
      context: { skipAudit: true },
    })

  await update({ status: 'generating', startedAt: new Date().toISOString(), attempts: (report.attempts ?? 0) + 1, error: null })
  const settings = feedbackSettings()
  const signal = AbortSignal.timeout(settings.timeoutMs)
  const calls: CallRecord[] = []
  const usage: Usage = { input: 0, output: 0 }

  try {
    const response = await payload.findByID({ collection: 'responses', id: responseId, depth: 0, overrideAccess: true })
    if (response.status !== 'submitted') throw new Error('The response is not submitted.')
    const versionId = typeof response.surveyVersion === 'object' ? response.surveyVersion.id : response.surveyVersion
    const [stored, answers, tree, docs] = await Promise.all([
      getScoresFor(payload, responseId),
      loadAnswers(payload, responseId),
      loadSurveyTree(payload, versionId),
      loadLibraryDocs(payload),
    ])
    const scores = stored ?? (await computeAndStoreScores(payload, response))
    const userId = typeof response.user === 'object' ? response.user?.id : response.user
    const user = userId
      ? await payload.findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true }).catch(() => null)
      : null
    const fromAnswer = typeof answers['I.1'] === 'string' ? answers['I.1'] : null
    const instValue = user?.institution ?? fromAnswer
    const institution: Institution | null = instValue === 'uoft' || instValue === 'york' ? instValue : null
    const priorities = (Array.isArray(answers['VII.1']) ? answers['VII.1'] : []).filter(isArea)

    // 1. Areas to write about.
    const areas: AreaInput[] = []
    const bands: Partial<Record<AreaKey, Band>> = {}
    for (const key of AREA_KEYS) {
      const s = scores.sections?.find((x) => x.sectionKey === key)
      if (!s?.assessed || !s.band) continue
      bands[key] = s.band
      const detail = (s.detail ?? {}) as Stored
      const items = new Map((detail.items ?? []).map((i) => [i.answerKey, i]))
      const pick = (keys?: string[]) => (keys ?? []).map((k) => items.get(k)).filter((i): i is ItemScore => i != null)
      areas.push({
        key,
        name: SECTION_NAMES[key]!,
        band: s.band,
        strengthItems: pick(detail.strengthItems),
        growthItems: pick(detail.growthItems).slice(0, settings.promptGrowthItems),
        growthMode: detail.growthMode === 'stretch' ? 'stretch' : 'improve',
      })
    }

    // 2. Retrieval and rerank per area (and per unassessed priority area). Every search query
    // in the report is embedded in one call first (trial keys allow few calls per minute).
    const areaQuestions = (key: AreaKey) =>
      tree.sections
        .find((s) => s.key === key)
        ?.questions.filter((q) => !q.archived && (q.type === 'likert' || q.type === 'matrix'))
        .map((q) => [q.label, q.prompt].filter(Boolean).join(': ')) ?? []
    const strengthQuery = (area: AreaInput) =>
      area.strengthItems.length ? [area.strengthItems.map((i) => `${i.label}: ${i.text}`).join('\n')] : []
    const unassessedPriorities = priorities.filter((k) => !areas.some((a) => a.key === k))
    const vectors = await embedQueries([
      ...areas.flatMap((a) => areaQueries(a.growthItems, strengthQuery(a))),
      ...unassessedPriorities.flatMap((k) => areaQuestions(k).slice(0, 3)),
    ])
    const pools = new Map<AreaKey, { query: string; ranked: Ranked[] }>()
    for (const area of areas) {
      const focus = area.growthItems.map((i) => `${i.label}: ${i.text}`).join('\n')
      pools.set(
        area.key,
        await retrieveForArea(payload, {
          sectionKey: area.key,
          institution,
          targets: area.growthItems,
          extraQueries: strengthQuery(area),
          vectors,
          // The practices themselves: generic EDIA wording would favour broad overview documents.
          queryText: `${area.name}: how to put these practices in place\n${focus}`,
          docs,
          signal,
        }),
      )
    }
    for (const key of unassessedPriorities) {
      const questions = areaQuestions(key)
      pools.set(
        key,
        await retrieveForArea(payload, {
          sectionKey: key,
          institution,
          targets: [],
          extraQueries: questions.slice(0, 3),
          vectors,
          queryText: `${SECTION_NAMES[key]}: how to put these practices in place\n${questions.join('\n')}`,
          docs,
          signal,
        }),
      )
    }

    // 3. Passage selection across the report, in area order.
    const usedBy = new Map<number, Set<AreaKey>>()
    const usedOutside = (key: AreaKey) =>
      new Set([...usedBy].filter(([, keys]) => [...keys].some((k) => k !== key)).map(([doc]) => doc))
    // Priority strategies should go beyond the area's goals, so documents the area call
    // already uses get the same penalty as documents used elsewhere.
    const choose = (key: AreaKey, { includeOwn = false } = {}) => {
      const selected = toPassageRecords(
        selectPassages(
          (pools.get(key)?.ranked ?? []).map((r) => ({ ...r, score: r.rerankScore })),
          {
            max: settings.maxPassages,
            perDocument: settings.perDocument,
            minScore: settings.minRerankScore,
            usedElsewhere: includeOwn ? new Set(usedBy.keys()) : usedOutside(key),
            repeatPenalty: settings.repeatPenalty,
          },
        ),
      )
      for (const p of selected) usedBy.set(p.documentId, (usedBy.get(p.documentId) ?? new Set()).add(key))
      return selected
    }
    const areaPassages = new Map(areas.map((a) => [a.key, choose(a.key)]))
    const priorityPassages = new Map(priorities.map((k) => [k, choose(k, { includeOwn: true })]))

    // 4. Generation.
    const content: ReportContent = emptyContent()
    await pool(areas, settings.concurrency, async (area) => {
      const passages = areaPassages.get(area.key)!
      const withGoals = passages.length > 0
      const ids = passages.map((p) => p.id)
      // documentId lets validation count different works, not passages (two from one work count once).
      const refs = passages.map((p) => ({ id: p.id, label: p.label, documentId: p.documentId }))
      const prompt = buildAreaPrompt({ sectionKey: area.key, areaName: area.name, band: area.band, strengthItems: area.strengthItems, growthItems: area.growthItems, growthMode: area.growthMode, withGoals })
      const rules = { sources: sourceRulesFor(promptVersion()), strengthsMode: prompt.strengthsMode }
      const result = await callValidated(
        { system: prompt.system, user: prompt.user, schema: areaSchema(ids), passages },
        (json) => checkArea(json, refs, withGoals, rules),
        (json) => salvageArea(checkArea(json, refs, withGoals, rules), refs),
        (json) => checkArea(json, refs, withGoals, rules).value,
        usage,
        signal,
      )
      const dropped = [...result.dropped]
      if (!withGoals) dropped.push('goals: no passage cleared the relevance threshold')
      calls.push({ kind: 'area', sectionKey: area.key, query: pools.get(area.key)!.query, passages, attempts: result.attempts, problems: result.problems, dropped })
      const feedback: AreaFeedback = {
        growthMode: area.growthMode,
        strengthsMode: prompt.strengthsMode,
        strengthsSummary: toChunks(result.value.strengthsSummary, passages),
        growthSummary: toChunks(result.value.growthSummary, passages),
        shortTermGoal: toChunks(result.value.shortTermGoal, passages),
        longerTermGoal: toChunks(result.value.longerTermGoal, passages),
      }
      content.areas[area.key] = feedback

      if (priorities.includes(area.key)) await priorityCall(area.key)
    })
    // Priority areas that weren't assessed have no area call to wait for.
    await pool(priorities.filter((k) => !content.areas[k]), settings.concurrency, priorityCall)

    async function priorityCall(key: AreaKey) {
      const passages = priorityPassages.get(key) ?? []
      const area = areas.find((a) => a.key === key)
      if (!passages.length) {
        calls.push({ kind: 'priority', sectionKey: key, query: pools.get(key)?.query ?? '', passages, attempts: 0, problems: [], dropped: ['strategies: no passage cleared the relevance threshold'] })
        return
      }
      const ids = passages.map((p) => p.id)
      const refs = passages.map((p) => ({ id: p.id, label: p.label }))
      const given = content.areas[key]
      const prompt = buildPriorityPrompt({
        areaName: SECTION_NAMES[key]!,
        band: bands[key] ?? null,
        focusItems: area?.growthItems.slice(0, 3) ?? [],
        areaQuestions: area ? [] : areaQuestions(key),
        givenGoals: [given?.shortTermGoal?.text, given?.longerTermGoal?.text].filter((t): t is string => Boolean(t)),
      })
      const result = await callValidated(
        { system: prompt.system, user: prompt.user, schema: prioritySchema(ids), passages },
        (json) => checkPriority(json, refs),
        (json) => salvagePriority(checkPriority(json, refs)),
        (json) => checkPriority(json, refs).value,
        usage,
        signal,
      )
      calls.push({ kind: 'priority', sectionKey: key, query: pools.get(key)!.query, passages, attempts: result.attempts, problems: result.problems, dropped: result.dropped })
      content.priorities[key] = {
        strategies: result.value.strategies.map((s) => toChunks(s, passages)).filter((s): s is CitedText => s != null),
      }
    }

    // 5. Reference snapshot for every passage cited anywhere in the report.
    const allPassages = calls.flatMap((c) => c.passages)
    const cited = new Set(
      [
        ...Object.values(content.areas).flatMap((a) => [a!.strengthsSummary, a!.growthSummary, a!.shortTermGoal, a!.longerTermGoal]),
        ...Object.values(content.priorities).flatMap((p) => p!.strategies),
      ].flatMap((t) => t?.chunkIds ?? []),
    )
    for (const p of allPassages) {
      if (!cited.has(p.chunkId)) continue
      content.passages[String(p.chunkId)] = { documentId: p.documentId, page: p.page }
    }
    const citedDocs = [...new Set(Object.values(content.passages).map((p) => p.documentId))]
    if (citedDocs.length) {
      const found = await payload.find({
        collection: 'documents',
        where: { id: { in: citedDocs } },
        limit: 0,
        pagination: false,
        depth: 0,
        overrideAccess: true,
        select: { title: true, authors: true, year: true, doi: true, sourceUrl: true, type: true, publication: true, itemType: true },
      })
      for (const d of found.docs) {
        content.references[String(d.id)] = {
          documentId: d.id,
          title: d.title,
          authors: d.authors ?? null,
          year: d.year ?? null,
          doi: d.doi ?? null,
          url: d.sourceUrl ?? null,
          type: (d.type as 'pdf' | 'web') ?? 'pdf',
          publication: d.publication ?? null,
          itemType: d.itemType ?? null,
        }
      }
    }

    const order = (c: CallRecord) => AREA_KEYS.indexOf(c.sectionKey) * 2 + (c.kind === 'priority' ? 1 : 0)
    calls.sort((a, b) => order(a) - order(b))
    const warnings = calls.flatMap((c) =>
      [...c.dropped, ...(c.attempts > 1 ? [`retried: ${c.problems.filter((p) => !p.startsWith('retry:')).join(' ')}`] : [])].map(
        (d) => `${SECTION_NAMES[c.sectionKey]} (${c.kind}): ${d}`,
      ),
    )
    if (warnings.length) payload.logger.warn({ msg: 'Report generated with warnings', report: report.id, warnings })

    await update({
      status: 'ready',
      content,
      retrieval: calls,
      retrievedChunkIds: [...new Set(allPassages.map((p) => p.chunkId))],
      warnings,
      generationModel: generationModel(),
      rerankModel: rerankModel(),
      embeddingModel: embeddingModel(),
      promptVersion: promptVersion(),
      inputTokens: usage.input || null,
      outputTokens: usage.output || null,
      generatedAt: new Date().toISOString(),
      error: null,
    })
    return { status: 'ready' }
  } catch (err) {
    const message =
      err instanceof AiError
        ? err.message
        : signal.aborted
          ? `Stopped after ${Math.round(settings.timeoutMs / 1000)} seconds.`
          : `Unexpected error: ${(err as Error).message}`
    payload.logger.error({ msg: 'Report generation failed', report: report.id, err })
    await update({ status: 'failed', error: message, retrieval: calls }).catch(() => undefined)
    return { status: 'failed', error: message }
  }
}
