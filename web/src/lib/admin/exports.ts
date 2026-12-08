import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadHandler, PayloadRequest } from 'payload'

import { userIsStaff } from '@/access'
import { writeAudit } from '@/hooks/audit'
import { execSql } from '@/lib/db'
import { BANDS, SECTION_NAMES } from '@/lib/scoring'
import { loadSurveyTree } from '@/lib/survey/versions'
import type { AnswerMap, AnswerValue, SurveyTree } from '@/lib/survey/types'

import { answerSlots, labelOf, pointsOf, questionIndex, rawValue } from './answers'

/**
 * CSV exports of submitted responses for the research team (column dictionary:
 * docs/export-columns.md). Rows are identified by participant ID, never username. Responses
 * of participants with an open withdrawal request are left out; anonymized responses are in.
 */

export type ExportFormat = 'wide' | 'long'
export type ExportFilters = {
  cohort?: string | null
  institution?: string | null
  /** Inclusive dates (YYYY-MM-DD) on the submission date, Toronto time. */
  from?: string | null
  to?: string | null
  /** A single response (the viewer's "Export this response"). */
  response?: number | null
}

export const SCORED_SECTIONS = Object.keys(SECTION_NAMES)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const BATCH = 200

export function parseFilters(params: URLSearchParams): { format: ExportFormat; filters: ExportFilters } | { error: string } {
  const format = params.get('format') ?? 'wide'
  if (format !== 'wide' && format !== 'long') return { error: 'format must be wide or long.' }
  const pick = (k: string) => params.get(k)?.trim() || null
  const filters: ExportFilters = {
    cohort: pick('cohort'),
    institution: pick('institution'),
    from: pick('from'),
    to: pick('to'),
    response: pick('response') ? Number(pick('response')) : null,
  }
  if (filters.institution && !['uoft', 'york', 'other'].includes(filters.institution))
    return { error: 'institution must be uoft, york or other.' }
  for (const k of ['from', 'to'] as const)
    if (filters[k] && !DATE.test(filters[k]!)) return { error: `${k} must be a date (YYYY-MM-DD).` }
  if (filters.response != null && !Number.isInteger(filters.response)) return { error: 'response must be an ID.' }
  return { format, filters }
}

type ResponseRow = {
  id: number
  participant_id: string
  cohort: string | null
  institution: string | null
  survey_version_id: number
  started_at: Date | string | null
  submitted_at: Date | string | null
}

/** The submitted responses an export includes, oldest submission first. */
export async function selectResponses(payload: Payload, f: ExportFilters): Promise<ResponseRow[]> {
  const conditions = [
    sql`r.status = 'submitted'`,
    // Pending withdrawals are left out; anonymized responses have no account and stay in.
    sql`(r.user_id IS NULL OR u.status = 'active')`,
  ]
  if (f.cohort) conditions.push(sql`r.cohort = ${f.cohort}`)
  if (f.institution) conditions.push(sql`r.institution::text = ${f.institution}`)
  if (f.from) conditions.push(sql`(r.submitted_at AT TIME ZONE 'America/Toronto')::date >= ${f.from}::date`)
  if (f.to) conditions.push(sql`(r.submitted_at AT TIME ZONE 'America/Toronto')::date <= ${f.to}::date`)
  if (f.response != null) conditions.push(sql`r.id = ${f.response}`)
  const where = sql.join(conditions, sql` AND `)
  const rows = await execSql(
    payload,
    sql`SELECT r.id, COALESCE(r.participant_id, 'P-' || lpad(r.user_id::text, 4, '0')) AS participant_id,
               r.cohort, r.institution::text AS institution, r.survey_version_id, r.started_at, r.submitted_at
          FROM responses r LEFT JOIN users u ON u.id = r.user_id
         WHERE ${where}
         ORDER BY r.submitted_at, r.id`,
  )
  return rows.rows as unknown as ResponseRow[]
}

/** Distinct cohorts on submitted responses, for the export filter. */
export async function exportCohorts(payload: Payload): Promise<string[]> {
  const rows = await execSql(
    payload,
    sql`SELECT DISTINCT cohort FROM responses WHERE cohort IS NOT NULL ORDER BY cohort`,
  )
  return rows.rows.map((r) => String(r.cohort))
}

// --- CSV --------------------------------------------------------------------------------

/**
 * One CSV cell. Quotes when needed, and defuses text that a spreadsheet would run as a
 * formula (cohort names are typed by admins).
 */
export function csvCell(value: unknown): string {
  if (value == null) return ''
  let s = value instanceof Date ? value.toISOString() : String(value)
  if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-?\d+(\.\d+)?$/.test(s))) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export const csvLine = (cells: unknown[]) => `${cells.map(csvCell).join(',')}\r\n`

const iso = (v: Date | string | null) => (v == null ? '' : new Date(v).toISOString())
const percent = (v: unknown) => (v == null ? '' : Number(v).toFixed(2))
const bandName = (key: unknown) => (key ? (BANDS.find((b) => b.key === key)?.label ?? String(key)) : '')

// --- Loading ----------------------------------------------------------------------------

type SectionScoreRow = { percent: unknown; band: unknown; assessed: boolean | null }
type Loaded = {
  answers: Map<number, AnswerMap>
  scores: Map<number, { scaleMode: string; matrixScoring: string; sections: Record<string, SectionScoreRow> }>
}

const idList = (ids: number[]) => sql`(SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::int)`

async function loadBatch(payload: Payload, ids: number[]): Promise<Loaded> {
  const [answerRows, scoreRows] = await Promise.all([
    execSql(payload, sql`SELECT response_id, answer_key, value FROM answers WHERE response_id IN ${idList(ids)}`),
    execSql(
      payload,
      sql`SELECT s.response_id, s.scale_mode::text AS scale_mode, s.matrix_scoring::text AS matrix_scoring,
                 ss.section_key::text AS section_key, ss.percent, ss.band::text AS band, ss.assessed
            FROM scores s LEFT JOIN scores_sections ss ON ss._parent_id = s.id
           WHERE s.response_id IN ${idList(ids)}`,
    ),
  ])
  const answers = new Map<number, AnswerMap>()
  for (const r of answerRows.rows) {
    const id = Number(r.response_id)
    if (!answers.has(id)) answers.set(id, {})
    answers.get(id)![String(r.answer_key)] = r.value as AnswerValue
  }
  const scores: Loaded['scores'] = new Map()
  for (const r of scoreRows.rows) {
    const id = Number(r.response_id)
    if (!scores.has(id))
      scores.set(id, { scaleMode: String(r.scale_mode), matrixScoring: String(r.matrix_scoring), sections: {} })
    if (r.section_key)
      scores.get(id)!.sections[String(r.section_key)] = {
        percent: r.percent,
        band: r.band,
        assessed: r.assessed as boolean | null,
      }
  }
  return { answers, scores }
}

async function loadTrees(payload: Payload, rows: ResponseRow[]) {
  const ids = [...new Set(rows.map((r) => r.survey_version_id))].sort((a, b) => a - b)
  const trees = new Map<number, SurveyTree>()
  for (const id of ids) trees.set(id, await loadSurveyTree(payload, id))
  return trees
}

// --- Files ------------------------------------------------------------------------------

export const WIDE_FIXED = [
  'participant_id',
  'cohort',
  'institution',
  'survey_version',
  'started_at',
  'submitted_at',
  'scale_mode',
  'matrix_scoring',
] as const

/** Answer columns: every answer slot of the included versions, in survey order (newest version's order wins). */
export function wideAnswerColumns(trees: SurveyTree[]): string[] {
  const seen = new Set<string>()
  const columns: string[] = []
  for (const tree of [...trees].reverse())
    for (const slot of answerSlots(tree))
      if (!seen.has(slot.answerKey)) {
        seen.add(slot.answerKey)
        columns.push(slot.answerKey)
      }
  return columns
}

export const wideScoreColumns = () => SCORED_SECTIONS.flatMap((k) => [`${k}_percent`, `${k}_band`])

export const LONG_COLUMNS = [
  'participant_id',
  'cohort',
  'institution',
  'survey_version',
  'submitted_at',
  'section',
  'question_key',
  'item_key',
  'answer_key',
  'value',
  'value_label',
  'points',
] as const

/** Generates the export file line by line, a batch of responses at a time. */
export async function* exportLines(
  payload: Payload,
  format: ExportFormat,
  rows: ResponseRow[],
): AsyncGenerator<string> {
  const trees = await loadTrees(payload, rows)
  const answerCols = format === 'wide' ? wideAnswerColumns([...trees.values()]) : []
  const indexes = new Map([...trees].map(([id, t]) => [id, questionIndex(t)]))
  const sectionOf = new Map<number, Map<string, string>>()
  for (const [id, t] of trees)
    sectionOf.set(id, new Map(answerSlots(t).map((s) => [s.answerKey, s.sectionKey])))

  // A byte-order mark so Excel reads the file as UTF-8 (curly quotes in labels, accents in cohorts).
  yield '﻿'
  yield format === 'wide'
    ? csvLine([...WIDE_FIXED, ...wideScoreColumns(), ...answerCols])
    : csvLine([...LONG_COLUMNS])

  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH)
    const { answers, scores } = await loadBatch(payload, batch.map((r) => r.id))
    for (const r of batch) {
      const tree = trees.get(r.survey_version_id)!
      const a = answers.get(r.id) ?? {}
      if (format === 'wide') {
        const s = scores.get(r.id)
        yield csvLine([
          r.participant_id,
          r.cohort,
          r.institution,
          tree.versionLabel,
          iso(r.started_at),
          iso(r.submitted_at),
          s?.scaleMode,
          s?.matrixScoring,
          ...SCORED_SECTIONS.flatMap((k) => {
            const sec = s?.sections[k]
            return sec?.assessed ? [percent(sec.percent), bandName(sec.band)] : ['', 'Not assessed']
          }),
          ...answerCols.map((key) => rawValue(a[key])),
        ])
      } else {
        const index = indexes.get(r.survey_version_id)!
        const sections = sectionOf.get(r.survey_version_id)!
        for (const slot of answerSlots(tree)) {
          const value = a[slot.answerKey]
          if (value == null) continue
          const q = index.get(slot.questionKey)
          yield csvLine([
            r.participant_id,
            r.cohort,
            r.institution,
            tree.versionLabel,
            iso(r.submitted_at),
            sections.get(slot.answerKey),
            slot.questionKey,
            slot.itemKey,
            slot.answerKey,
            rawValue(value),
            labelOf(q, value),
            pointsOf(q, value),
          ])
        }
      }
    }
  }
}

const filename = (format: ExportFormat, f: ExportFilters) => {
  const date = new Date().toISOString().slice(0, 10)
  const scope = f.response != null ? `response-${f.response}` : 'responses'
  return `shifts-${scope}-${format}-${date}.csv`
}

/** GET /api/responses/export?format=wide|long&cohort=&institution=&from=&to=&response= */
export const exportHandler: PayloadHandler = async (req: PayloadRequest) => {
  if (!userIsStaff(req.user as never))
    return Response.json({ message: 'Only admins and researchers can export responses.' }, { status: 403 })
  const parsed = parseFilters(new URL(req.url ?? '', 'http://localhost').searchParams)
  if ('error' in parsed) return Response.json({ message: parsed.error }, { status: 400 })
  const { format, filters } = parsed

  const rows = await selectResponses(req.payload, filters)
  await writeAudit(req, {
    action: 'responses.export',
    targetCollection: 'responses',
    targetId: filters.response != null ? String(filters.response) : 'all',
    details: { format, rows: rows.length, filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v != null)) },
  })

  const encoder = new TextEncoder()
  const lines = exportLines(req.payload, format, rows)
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await lines.next()
      if (done) controller.close()
      else controller.enqueue(encoder.encode(value))
    },
    async cancel() {
      await lines.return(undefined)
    },
  })
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename(format, filters)}"`,
      'Cache-Control': 'no-store',
    },
  })
}
