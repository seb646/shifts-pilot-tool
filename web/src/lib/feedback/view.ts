/**
 * The AI feedback part of the results page. Server only. A submitted response with no
 * report yet (submitted before Phase 5, or a lost job) gets one queued on first view.
 */
import type { Payload } from 'payload'

import { withReferenceDetails } from './referenceDetails'
import { loadPrompt } from './prompts'
import { renderFeedback, type FeedbackView } from './render'
import { getReportFor, PARTICIPANT_RETRIES, queueReport, reportState } from './store'
import type { ReportContent } from './types'

export type FeedbackState = {
  state: 'pending' | 'ready' | 'failed'
  view: FeedbackView | null
  /** A failed report the participant may retry ("Try again"). */
  canRetry: boolean
  /** How a ready report was made, for the note on the results page. */
  about: AiAbout | null
}

export type AiAbout = {
  generationModel: string | null
  embeddingModel: string | null
  rerankModel: string | null
  promptVersion: string | null
  generatedAt: string | null
  /** Documents in the library now (not excluded, embedded). */
  libraryCount: number | null
  /** The area prompt's system instructions for the report's prompt version. */
  instructions: string | null
}

async function aboutReport(payload: Payload, report: NonNullable<Awaited<ReturnType<typeof getReportFor>>>): Promise<AiAbout> {
  let instructions: string | null = null
  try {
    instructions = report.promptVersion ? loadPrompt('area', report.promptVersion).system?.trim() || null : null
  } catch {
    instructions = null
  }
  const libraryCount = await payload
    .count({
      collection: 'documents',
      where: { and: [{ status: { equals: 'embedded' } }, { excluded: { not_equals: true } }] },
      overrideAccess: true,
    })
    .then((r) => r.totalDocs)
    .catch(() => null)
  return {
    generationModel: report.generationModel ?? null,
    embeddingModel: report.embeddingModel ?? null,
    rerankModel: report.rerankModel ?? null,
    promptVersion: report.promptVersion ?? null,
    generatedAt: report.generatedAt ?? null,
    libraryCount,
    instructions,
  }
}

export async function loadFeedback(payload: Payload, responseId: number): Promise<FeedbackState> {
  let report = await getReportFor(payload, responseId)
  if (reportState(report) === 'none') {
    await queueReport(payload, responseId)
    report = await getReportFor(payload, responseId)
  }
  const state = reportState(report)
  if (state === 'ready') {
    const [content, about] = await Promise.all([
      withReferenceDetails(payload, report!.content as ReportContent),
      aboutReport(payload, report!),
    ])
    return { state, view: renderFeedback(content), canRetry: false, about }
  }
  if (state === 'failed') {
    return { state, view: null, canRetry: (report?.attempts ?? 0) <= PARTICIPANT_RETRIES, about: null }
  }
  return { state: 'pending', view: null, canRetry: false, about: null }
}
