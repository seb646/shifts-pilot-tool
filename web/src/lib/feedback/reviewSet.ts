/**
 * The review set for the SHIFTS team (Build Plan, Phase 5 steps 1 and 6): reports for a
 * range of answer profiles, generated with each candidate model, written side by side so
 * the team can judge tone, usefulness and citations and choose the model.
 *
 * Each profile becomes a temporary participant ("review-…"), is submitted and generated
 * once per model, and is deleted afterwards. Nothing else in the database changes.
 */
import type { Payload } from 'payload'

import { AREA_KEYS } from '@/lib/library/rows'
import { SECTION_NAMES, bandLabel } from '@/lib/scoring'
import { getScoresFor } from '@/lib/scoring/store'
import { getResponseForUser, saveAnswers, startResponse, submitResponse } from '@/lib/survey/responses'
import { allowedValues, computeVisibility, locateAnswerKey } from '@/lib/survey/tree'
import type { AnswerMap, SurveyTree } from '@/lib/survey/types'
import { loadSurveyTree } from '@/lib/survey/versions'

import { generateReport } from './generate'
import { apaReferenceText } from './apa'
import { partsToString, renderFeedback, type RenderedText } from './render'
import { getReportFor, queueReport } from './store'
import type { CallRecord, ReportContent } from './types'

export type Profile = {
  key: string
  description: string
  intake: AnswerMap
  /** Rating for the n-th rated item (cycled), as '1'–'5', 'unsure' or 'na'. */
  ratings: string[]
  priorities: string[]
}

const SOCIAL = { 'I.1': 'uoft', 'I.2': ['social_sciences'], 'I.3': 'yes', 'I.4': 'no', 'I.5': 'no' }

export const PROFILES: Profile[] = [
  { key: 'starting-out', description: 'U of T social scientist, mostly just starting (ratings 1–2)', intake: SOCIAL, ratings: ['1', '2', '1', '2', '3'], priorities: ['team'] },
  { key: 'mixed', description: 'U of T, Social Sciences and Medicine, a mix of strengths and gaps', intake: { ...SOCIAL, 'I.2': ['social_sciences', 'medicine'] }, ratings: ['4', '2', '5', '1', '3'], priorities: ['design', 'grants'] },
  { key: 'leading', description: 'York researcher already doing most things consistently (ratings 4–5): stretch goals', intake: { ...SOCIAL, 'I.1': 'york' }, ratings: ['4', '5', '4', '4', '5'], priorities: ['dissemination'] },
  { key: 'engineering', description: 'U of T engineer, no human data (Data and Analysis not assessed), asks for advice on it anyway', intake: { 'I.1': 'uoft', 'I.2': ['engineering'], 'I.3': 'no', 'I.4': 'no', 'I.5': 'no' }, ratings: ['3', '2', '3', '4'], priorities: ['data'] },
  { key: 'uncertain', description: 'Natural scientist with many Unsure and Not applicable answers', intake: { 'I.1': 'uoft', 'I.2': ['natural_sciences'], 'I.3': 'unsure', 'I.4': 'yes', 'I.5': 'no' }, ratings: ['unsure', '2', 'na', '3', 'unsure', '1'], priorities: [] },
  { key: 'middle', description: 'Social scientist answering "sometimes" to everything (ratings 3)', intake: SOCIAL, ratings: ['3'], priorities: [] },
]

/** A complete answer set for a profile: intake as given, ratings cycled, other choices first option. */
export function profileAnswers(tree: SurveyTree, profile: Profile): AnswerMap {
  const answers: AnswerMap = { ...profile.intake, ...(profile.priorities.length ? { 'VII.1': profile.priorities } : {}) }
  let n = 0
  for (let pass = 0; pass < 5; pass++) {
    let added = false
    for (const key of computeVisibility(tree, answers).answerKeys) {
      if (answers[key] !== undefined) continue
      const { question } = locateAnswerKey(tree, key)!
      const values = allowedValues(question)
      if (question.key === 'VII.1') continue
      const want = profile.ratings[n % profile.ratings.length]!
      if (values.includes('1')) {
        answers[key] = values.includes(want) ? want : values.includes('unsure') ? 'unsure' : '3'
        n++
      } else answers[key] = question.type === 'multi' ? [values[0]!] : question.key === 'II.8' ? 'no' : values[0]!
      added = true
    }
    if (!added) break
  }
  return answers
}

const textLine = (t: RenderedText | null) =>
  t ? `${partsToString(t.parts)}${t.rationaleParts ? ` _Why:_ ${partsToString(t.rationaleParts)}` : ''}` : '_(none)_'

/** Markdown for one generated report, for the review document. */
export function reportMarkdown(content: ReportContent, calls: CallRecord[], bands: Record<string, string>): string {
  const v = renderFeedback(content)
  const out: string[] = []
  for (const key of AREA_KEYS) {
    const a = v.areas[key]
    if (!a) {
      out.push(`**${SECTION_NAMES[key]}**: not assessed`, '')
      continue
    }
    const g = v.goals.find((x) => x.key === key)
    out.push(
      `**${SECTION_NAMES[key]}** (${bands[key] ?? '?'}${a.growthMode === 'stretch' ? ', stretch' : ''})`,
      '',
      `- Strengths: ${textLine(a.strengths)}`,
      `- Growth: ${textLine(a.growth)}`,
      `- Next six months: ${textLine(g?.shortTerm ?? null)}`,
      `- Longer term: ${textLine(g?.longerTerm ?? null)}`,
      '',
    )
  }
  for (const p of v.priorities) {
    out.push(`**Priority: ${p.name}**`, '', ...p.strategies.map((s) => `- ${textLine(s)}`), '')
  }
  if (v.references.length) {
    out.push('References:', '', ...v.references.map((r) => `${r.n}. ${apaReferenceText(r)}`), '')
  }
  const notes = calls.flatMap((c) => [
    ...(c.attempts > 1 ? [`${SECTION_NAMES[c.sectionKey]} (${c.kind}): retried`] : []),
    ...c.dropped.map((d) => `${SECTION_NAMES[c.sectionKey]} (${c.kind}): dropped ${d}`),
  ])
  if (notes.length) out.push('<details><summary>Validation notes</summary>', '', ...notes.map((n) => `- ${n}`), '', '</details>', '')
  return out.join('\n')
}

export type ReviewResult = { profile: Profile; model: string; markdown: string; error?: string }

/** Generates every profile with every model. `onProgress` reports each step. */
export async function buildReviewSet(
  payload: Payload,
  models: string[],
  { profiles = PROFILES, onProgress }: { profiles?: Profile[]; onProgress?: (msg: string) => void } = {},
): Promise<ReviewResult[]> {
  const results: ReviewResult[] = []
  const stamp = Date.now().toString(36)
  const previousModel = process.env.COHERE_CHAT_MODEL
  for (const profile of profiles) {
    const user = await payload.create({
      collection: 'users',
      data: { username: `review-${profile.key}-${stamp}`, password: `review-${stamp}-${Math.random()}`, role: 'participant', status: 'active' },
      overrideAccess: true,
      context: { skipAudit: true },
    })
    try {
      const response = (await startResponse(payload, user))!
      const versionId = typeof response.surveyVersion === 'object' ? response.surveyVersion.id : response.surveyVersion
      const tree = await loadSurveyTree(payload, versionId)
      const answers = profileAnswers(tree, profile)
      const saved = await saveAnswers(payload, user, Object.entries(answers).map(([answerKey, value]) => ({ answerKey, value: value ?? null })))
      if (!saved.ok) throw new Error(`Couldn't save answers for ${profile.key}.`)
      const submitted = await submitResponse(payload, user)
      if (!submitted.ok) throw new Error(`Couldn't submit ${profile.key}: ${JSON.stringify(submitted)}`)
      const responseId = (await getResponseForUser(payload, user.id))!.id
      const scores = await getScoresFor(payload, responseId)
      const bands = Object.fromEntries((scores?.sections ?? []).filter((s) => s.band).map((s) => [s.sectionKey, bandLabel(s.band!)]))
      for (const model of models) {
        onProgress?.(`${profile.key} · ${model}`)
        process.env.COHERE_CHAT_MODEL = model
        await queueReport(payload, responseId, { force: true })
        const outcome = await generateReport(payload, responseId)
        const report = (await getReportFor(payload, responseId))!
        results.push({
          profile,
          model: report.generationModel ?? model,
          markdown: outcome.status === 'ready' ? reportMarkdown(report.content as ReportContent, (report.retrieval as CallRecord[]) ?? [], bands) : '',
          ...(outcome.status !== 'ready' ? { error: outcome.error ?? outcome.status } : {}),
        })
      }
    } finally {
      if (previousModel === undefined) delete process.env.COHERE_CHAT_MODEL
      else process.env.COHERE_CHAT_MODEL = previousModel
      const response = await getResponseForUser(payload, user.id)
      if (response) await payload.delete({ collection: 'responses', id: response.id, overrideAccess: true, context: { skipAudit: true } })
      await payload.delete({ collection: 'users', id: user.id, overrideAccess: true, context: { skipAudit: true } })
    }
  }
  return results
}

export function reviewMarkdown(results: ReviewResult[], meta: { promptVersion: string; date: string }): string {
  const models = [...new Set(results.map((r) => r.model))]
  const out = [
    '# AI feedback review set',
    '',
    `Generated ${meta.date} with prompt ${meta.promptVersion}; models: ${models.join(', ')}. ` +
      'Each profile is a made-up participant. For each, compare the models on tone (supportive, non-evaluative), ' +
      'usefulness (concrete, doable goals), and whether each citation supports what it is attached to.',
    '',
  ]
  for (const profile of [...new Set(results.map((r) => r.profile))]) {
    out.push(`## ${profile.key}: ${profile.description}`, '')
    for (const r of results.filter((x) => x.profile === profile)) {
      out.push(`### ${r.model}`, '', r.error ? `Failed: ${r.error}` : r.markdown, '')
    }
  }
  return out.join('\n')
}
