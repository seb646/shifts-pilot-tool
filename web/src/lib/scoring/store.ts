import type { Payload, PayloadRequest } from 'payload'

import { writeAudit } from '@/hooks/audit'
import { inTransaction } from '@/lib/db'
import type { Score } from '@/payload-types'
import { loadAnswers } from '@/lib/survey/responses'
import type { AnswerMap, SurveyTree } from '@/lib/survey/types'
import { loadSurveyTree } from '@/lib/survey/versions'
import {
  bandLabel,
  DEFAULT_SETTINGS,
  scoreResponse,
  type ScoreResult,
  type ScoringSettings,
} from './index'

const SHORT_NAMES: Record<string, string> = {
  team: 'Team',
  design: 'Design',
  data: 'Data',
  dissemination: 'Dissemination',
  grants: 'Grants',
}

const systemReq = (transactionID?: number | string): Partial<PayloadRequest> => ({
  transactionID,
  context: { skipAudit: true },
})

export async function getScoringSettings(payload: Payload): Promise<ScoringSettings> {
  const doc = (await payload.findGlobal({
    slug: 'scoring-settings',
    overrideAccess: true,
    depth: 0,
  })) as Partial<ScoringSettings> | null
  return {
    scaleMode: doc?.scaleMode === 'rescaled' ? 'rescaled' : DEFAULT_SETTINGS.scaleMode,
    matrixScoring: doc?.matrixScoring === 'perRow' ? 'perRow' : DEFAULT_SETTINGS.matrixScoring,
  }
}

/** "Team 80% Leading · Design 30% Emerging · Data not assessed · …" for the admin list. */
export function summaryLine(result: ScoreResult): string {
  return result.sections
    .map((s) => {
      const name = SHORT_NAMES[s.key] ?? s.name
      return s.percent == null
        ? `${name} not assessed`
        : `${name} ${s.percent}% ${bandLabel(s.band!)}`
    })
    .join(' · ')
}

const itemDetail = (i: ScoreResult['sections'][number]['items'][number]) => ({
  answerKey: i.answerKey,
  questionKey: i.questionKey,
  itemKey: i.itemKey,
  label: i.label,
  text: i.text,
  citations: i.citations,
  value: i.value,
  points: i.points,
})

/** Replaces the stored scores for a response with a freshly computed result. */
export async function writeScores(
  payload: Payload,
  responseId: number,
  result: ScoreResult,
  transactionID?: number | string,
): Promise<Score> {
  const req = systemReq(transactionID)
  await payload.delete({
    collection: 'scores',
    where: { response: { equals: responseId } },
    overrideAccess: true,
    req,
  })
  return payload.create({
    collection: 'scores',
    overrideAccess: true,
    req,
    data: {
      response: responseId,
      summary: summaryLine(result),
      scaleMode: result.settings.scaleMode,
      matrixScoring: result.settings.matrixScoring,
      computedAt: new Date().toISOString(),
      consistent: result.consistent,
      sections: result.sections.map((s) => ({
        sectionKey: s.key as 'team',
        percent: s.percent,
        band: s.band,
        scorableCount: s.scorableCount,
        assessed: s.assessed,
        strongest: result.strongest.includes(s.key),
        growth: result.growth.includes(s.key),
        shareSuccesses: result.shareSuccesses.includes(s.key),
        detail: {
          items: s.items.map(itemDetail),
          strengthItems: s.strengthItems.map((i) => i.answerKey),
          growthItems: s.growthItems.map((i) => i.answerKey),
          growthMode: s.growthMode,
        },
      })),
    },
  })
}

/** Scores a response from its stored answers and saves the result. */
export async function computeAndStoreScores(
  payload: Payload,
  response: { id: number; surveyVersion: number | { id: number } },
  options: {
    transactionID?: number | string
    tree?: SurveyTree
    answers?: AnswerMap
    settings?: ScoringSettings
  } = {},
): Promise<Score> {
  const versionId =
    typeof response.surveyVersion === 'object' ? response.surveyVersion.id : response.surveyVersion
  const [tree, answers, settings] = await Promise.all([
    options.tree ?? loadSurveyTree(payload, versionId),
    options.answers ?? loadAnswers(payload, response.id),
    options.settings ?? getScoringSettings(payload),
  ])
  return writeScores(
    payload,
    response.id,
    scoreResponse(tree, answers, settings),
    options.transactionID,
  )
}

export async function getScoresFor(payload: Payload, responseId: number): Promise<Score | null> {
  const found = await payload.find({
    collection: 'scores',
    where: { response: { equals: responseId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return found.docs[0] ?? null
}

/**
 * Recomputes every submitted response with the saved settings (after a settings change).
 * Runs in one transaction so the admin view never shows a mix of old and new settings.
 */
export async function recomputeAllScores(payload: Payload, req: PayloadRequest): Promise<number> {
  const settings = await getScoringSettings(payload)
  const responses = await payload.find({
    collection: 'responses',
    where: { status: { equals: 'submitted' } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const trees = new Map<number, SurveyTree>()
  await inTransaction(payload, async (tx) => {
    for (const response of responses.docs) {
      const versionId =
        typeof response.surveyVersion === 'object'
          ? response.surveyVersion.id
          : response.surveyVersion
      if (!trees.has(versionId)) trees.set(versionId, await loadSurveyTree(payload, versionId))
      await computeAndStoreScores(payload, response, {
        transactionID: tx,
        tree: trees.get(versionId),
        settings,
      })
    }
    await writeAudit({ ...req, transactionID: tx } as PayloadRequest, {
      action: 'scores.recompute',
      targetCollection: 'scores',
      targetId: 'all',
      details: { responses: responses.docs.length, ...settings },
    })
  })
  return responses.docs.length
}
