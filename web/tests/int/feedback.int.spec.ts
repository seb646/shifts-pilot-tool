import http from 'node:http'
import type { AddressInfo } from 'node:net'

import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { execSql } from '@/lib/db'
import { generateReport } from '@/lib/feedback/generate'
import { promptVersion } from '@/lib/feedback/prompts'
import { getReportFor, queueReport, REPORT_QUEUE, reportState } from '@/lib/feedback/store'
import type { CallRecord, ReportContent } from '@/lib/feedback/types'
import { loadResultsView } from '@/lib/results/view'
import { getResponseForUser, resetResponse, saveAnswers, startResponse, submitResponse } from '@/lib/survey/responses'
import type { AnswerMap } from '@/lib/survey/types'
import { loadSurveyTree } from '@/lib/survey/versions'
import config from '@/payload.config'
import type { User } from '@/payload-types'
import { removeSampleLibrary, seedSampleLibrary } from '../fixtures/library'
import { completeAnswers } from '../fixtures/survey'

/**
 * A stand-in Cohere API for rerank and chat. `mode` sets how chat replies:
 *  valid          a correct reply citing the first passages
 *  invalidOnce    first reply cites a passage that wasn't supplied, then a correct one
 *  alwaysInvalid  goals never cite anything (summaries are fine)
 *  outage         HTTP 503 for every chat call
 */
let fake: http.Server
let mode: 'valid' | 'invalidOnce' | 'alwaysInvalid' | 'outage' = 'valid'
const bodies: string[] = []
let embedCalls = 0

type Schema = { properties?: Record<string, Schema>; items?: Schema }

/** Passage ids come from the [P1] headers in the last user message. */
function chatReply(schema: Schema, attempt: number, ids: string[]) {
  const props = schema.properties ?? {}
  const good = mode === 'valid' || (mode === 'invalidOnce' && attempt > 1)
  const cite = good ? (ids.length ? ` [${ids[0]}]` : '') : mode === 'invalidOnce' ? ' [P99]' : ''
  if (props.strategies) return { strategies: [1, 2].map((n) => ({ text: `Try strategy ${n}${cite}.` })) }
  return {
    strengthsSummary: { text: 'You are creating an inclusive research team and research environment by posting roles widely.' },
    growthSummary: { text: `You can build further strength in this area by planning accommodations${ids.length ? ` [${ids[0]}]` : ''}.` },
    ...(props.shortTermGoal
      ? {
          shortTermGoal: { text: 'Draft a recruitment checklist this term.', rationale: `Structured criteria reduce bias${cite}.` },
          longerTermGoal: { text: 'Build an accessible team space.', rationale: `Planning ahead removes barriers${cite}.` },
        }
      : {}),
  }
}

function startFakeCohere(): Promise<string> {
  fake = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      bodies.push(body)
      const json = JSON.parse(body)
      if (req.url === '/v2/embed') {
        embedCalls++
        const texts = json.texts as string[]
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ embeddings: { float: texts.map(() => Array.from({ length: 1024 }, (_, i) => (i === 0 ? 1 : 0))) } }))
        return
      }
      if (req.url === '/v2/rerank') {
        const docs = json.documents as string[]
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ results: docs.map((_, index) => ({ index, relevance_score: 0.9 - index * 0.01 })).slice(0, json.top_n) }))
        return
      }
      if (req.url === '/v2/chat') {
        if (mode === 'outage') {
          res.writeHead(503).end('{}')
          return
        }
        const messages = json.messages as { role: string; content: string }[]
        const retry = messages.filter((m) => m.role === 'assistant').length + 1
        const ids = [...new Set([...(messages.find((m) => m.content.includes('<passages>'))?.content ?? '').matchAll(/^\[(P\d+)\]/gm)].map((m) => m[1]!))]
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            finish_reason: 'COMPLETE',
            message: { role: 'assistant', content: [{ type: 'text', text: JSON.stringify(chatReply(json.response_format.schema, retry, ids)) }] },
            usage: { billed_units: { input_tokens: 100, output_tokens: 50 } },
          }),
        )
        return
      }
      res.writeHead(404).end()
    })
  })
  return new Promise((resolve) => fake.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(fake.address() as AddressInfo).port}`)))
}

let payload: Payload
let admin: User
let sample: Record<string, number>
let fakeUrl: string
const run = Math.random().toString(36).slice(2, 8)
let n = 0
const uniq = (prefix: string) => `${prefix}${run}${++n}`.toLowerCase()
const ENV_KEYS = ['COHERE_API_KEY', 'COHERE_BASE_URL', 'EMBED_PROVIDER', 'COHERE_MAX_ATTEMPTS', 'AI_PROVIDER'] as const
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))

function useFakeCohere() {
  process.env.COHERE_API_KEY = 'test-key'
  process.env.COHERE_BASE_URL = fakeUrl
  process.env.EMBED_PROVIDER = 'standin' // the sample library uses stand-in embeddings
  process.env.COHERE_MAX_ATTEMPTS = '1'
  delete process.env.AI_PROVIDER
}

/** Signs up a participant, answers everything with `rating`, and submits. */
async function submitWith(intake: AnswerMap, rating: string, extra: AnswerMap = {}) {
  const user = await payload.create({
    collection: 'users',
    data: { username: uniq('fb-'), password: 'correct-horse-battery', role: 'participant', status: 'active' },
    overrideAccess: true,
  })
  const response = (await startResponse(payload, user))!
  const versionId = typeof response.surveyVersion === 'object' ? response.surveyVersion.id : response.surveyVersion
  const tree = await loadSurveyTree(payload, versionId)
  const answers = completeAnswers(tree, { ...intake, ...extra }, rating)
  const saved = await saveAnswers(payload, user, Object.entries(answers).map(([answerKey, value]) => ({ answerKey, value: value ?? null })))
  expect(saved.ok).toBe(true)
  expect(await submitResponse(payload, user)).toEqual({ ok: true })
  const fresh = (await payload.findByID({ collection: 'users', id: user.id, overrideAccess: true })) as User
  return { user: fresh, response: (await getResponseForUser(payload, user.id))! }
}

const UOFT = { 'I.1': 'uoft', 'I.2': ['social_sciences'], 'I.3': 'yes', 'I.4': 'no', 'I.5': 'no' }
const YORK = { ...UOFT, 'I.1': 'york' }

const allCited = (content: ReportContent) =>
  [
    ...Object.values(content.areas).flatMap((a) => [a!.strengthsSummary, a!.growthSummary, a!.shortTermGoal, a!.longerTermGoal]),
    ...Object.values(content.priorities).flatMap((p) => p!.strategies),
  ].filter((t): t is NonNullable<typeof t> => t != null)

beforeAll(async () => {
  payload = await getPayload({ config })
  admin = await payload.create({
    collection: 'users',
    data: { username: uniq('fbadmin-'), password: 'correct-horse-battery', role: 'admin', status: 'active' },
    overrideAccess: true,
  })
  await removeSampleLibrary(payload)
  sample = await seedSampleLibrary(payload)
  fakeUrl = await startFakeCohere()
})

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
  mode = 'valid'
})

afterAll(async () => {
  await removeSampleLibrary(payload)
  await new Promise((r) => fake.close(r))
})

describe('AI feedback reports', () => {
  it('queues a report and a job when a response is submitted', async () => {
    const { response } = await submitWith(UOFT, '2')
    const report = await getReportFor(payload, response.id)
    expect(report?.status).toBe('queued')
    const jobs = await payload.find({
      collection: 'payload-jobs',
      where: { and: [{ queue: { equals: REPORT_QUEUE } }, { 'input.responseId': { equals: response.id } }] },
      overrideAccess: true,
    })
    expect(jobs.docs.length).toBe(1)
    // Queuing again doesn't duplicate anything.
    expect(await queueReport(payload, response.id)).toBe(false)
  })

  it('generates a stored report in which every goal cites a library passage (stand-ins, no key)', async () => {
    process.env.AI_PROVIDER = 'standin'
    process.env.EMBED_PROVIDER = 'standin'
    const { response } = await submitWith(UOFT, '2', { 'VII.1': ['team', 'grants'] })
    expect(await generateReport(payload, response.id)).toEqual({ status: 'ready' })
    const report = (await getReportFor(payload, response.id))!
    expect(report.status).toBe('ready')
    expect(report.generationModel).toBe('stand-in-generate-v1')
    expect(report.promptVersion).toBe(promptVersion())
    const content = report.content as ReportContent
    expect(Object.keys(content.areas).length).toBeGreaterThanOrEqual(4)
    for (const area of Object.values(content.areas)) {
      for (const goal of [area!.shortTermGoal, area!.longerTermGoal]) {
        if (!goal) continue
        expect(goal.chunkIds.length).toBeGreaterThan(0)
        expect(goal.rationale).toBeTruthy()
      }
    }
    expect(content.priorities.team?.strategies.length).toBeGreaterThanOrEqual(2)
    // Every citation resolves to a document in the reference snapshot and in the library.
    const chunkIds = allCited(content).flatMap((t) => t.chunkIds)
    expect(chunkIds.length).toBeGreaterThan(0)
    for (const id of chunkIds) {
      const docId = content.passages[String(id)]!.documentId
      expect(content.references[String(docId)]).toBeTruthy()
      const exists = await execSql(payload, sql`SELECT 1 FROM documents d JOIN chunks c ON c.document_id = d.id WHERE c.id = ${id}`)
      expect(exists.rows.length).toBe(1)
    }
    // The report records what each call was given.
    const calls = report.retrieval as CallRecord[]
    expect(calls.some((c) => c.kind === 'priority' && c.sectionKey === 'grants')).toBe(true)
    expect(report.retrievedChunkIds).toEqual(expect.arrayContaining(chunkIds))
  })

  it('follows the citation selection rules', async () => {
    process.env.AI_PROVIDER = 'standin'
    process.env.EMBED_PROVIDER = 'standin'
    const york = await submitWith(YORK, '1', { 'VII.1': ['team'] })
    await generateReport(payload, york.response.id)
    const report = (await getReportFor(payload, york.response.id))!
    const calls = report.retrieval as CallRecord[]
    const given = calls.flatMap((c) => c.passages)
    expect(given.length).toBeGreaterThan(0)
    // Never an excluded document; never another institution's documents.
    expect(given.some((p) => p.documentId === sample.excluded)).toBe(false)
    const uoftDocs = await execSql(payload, sql`SELECT id FROM documents WHERE institution = 'uoft'`)
    const uoftIds = new Set(uoftDocs.rows.map((r) => Number(r.id)))
    expect(given.some((p) => uoftIds.has(p.documentId))).toBe(false)
    for (const call of calls) {
      // At most 2 passages per document per call, at most 8 per call, all above the threshold.
      const perDoc = new Map<number, number>()
      for (const p of call.passages) perDoc.set(p.documentId, (perDoc.get(p.documentId) ?? 0) + 1)
      expect(Math.max(0, ...perDoc.values())).toBeLessThanOrEqual(2)
      expect(call.passages.length).toBeLessThanOrEqual(8)
      // Passage ids are P1…Pn in order.
      expect(call.passages.map((p) => p.id)).toEqual(call.passages.map((_, i) => `P${i + 1}`))
    }
  })

  it('retries an invalid reply once and records it', async () => {
    useFakeCohere()
    mode = 'invalidOnce'
    const { response } = await submitWith(UOFT, '2')
    expect((await generateReport(payload, response.id)).status).toBe('ready')
    const report = (await getReportFor(payload, response.id))!
    const calls = report.retrieval as CallRecord[]
    const withGoals = calls.filter((c) => c.kind === 'area' && c.passages.length)
    expect(withGoals.length).toBeGreaterThan(0)
    for (const c of withGoals) {
      expect(c.attempts).toBe(2)
      expect(c.problems.join(' ')).toMatch(/P99/)
      // Prompt v4+ keeps text that cites fewer different sources than asked, with a note;
      // nothing else should be dropped once the retry fixes the invalid citation.
      expect(c.dropped.filter((d) => !d.includes('different source'))).toEqual([])
    }
    // Citations are stored where they occur in the text.
    const goal = Object.values((report.content as ReportContent).areas).find((a) => a!.shortTermGoal)!.shortTermGoal!
    expect(goal.rationale).toMatch(/\[\[chunk:\d+\]\]\.$/)
    const content = report.content as ReportContent
    for (const t of allCited(content)) for (const id of t.chunkIds) expect(content.passages[String(id)]).toBeTruthy()
    expect(report.inputTokens).toBeGreaterThan(0)
  })

  it('drops goals that still have no citation after the retry, keeping the summaries', async () => {
    useFakeCohere()
    mode = 'alwaysInvalid'
    const { response } = await submitWith(UOFT, '2')
    expect((await generateReport(payload, response.id)).status).toBe('ready')
    const report = (await getReportFor(payload, response.id))!
    const content = report.content as ReportContent
    const areas = Object.values(content.areas)
    expect(areas.length).toBeGreaterThan(0)
    for (const a of areas) {
      expect(a!.shortTermGoal).toBeNull()
      expect(a!.longerTermGoal).toBeNull()
      expect(a!.growthSummary?.text).toMatch(/^You can build further strength/)
    }
    expect((report.warnings as string[]).join('\n')).toMatch(/shortTermGoal: shortTermGoal must cite at least one passage/)
  })

  it('a Cohere outage leaves the results page working and the report retryable', async () => {
    useFakeCohere()
    mode = 'outage'
    const { user, response } = await submitWith(UOFT, '3')
    const outcome = await generateReport(payload, response.id)
    expect(outcome.status).toBe('failed')
    expect(outcome.error).toMatch(/unavailable/i)
    const report = (await getReportFor(payload, response.id))!
    expect(report.status).toBe('failed')
    expect(reportState(report)).toBe('failed')
    // The code-rendered results still load.
    const view = await loadResultsView(payload, user, response)
    expect(view.areas.length).toBe(5)
    // Retry: back to Queued, then Ready once Cohere is back.
    expect(await queueReport(payload, response.id)).toBe(true)
    expect((await getReportFor(payload, response.id))!.status).toBe('queued')
    mode = 'valid'
    expect((await generateReport(payload, response.id)).status).toBe('ready')
  })

  it('embeds all of a report\'s search queries in one call', async () => {
    useFakeCohere()
    delete process.env.EMBED_PROVIDER // real (fake) embeddings for queries
    const { response } = await submitWith(UOFT, '2', { 'VII.1': ['team', 'data'] })
    embedCalls = 0
    await generateReport(payload, response.id)
    expect(embedCalls).toBe(1)
  })

  it('sends Cohere no usernames or account ids', async () => {
    useFakeCohere()
    bodies.length = 0
    const { user, response } = await submitWith(UOFT, '2', { 'VII.1': ['design'] })
    await generateReport(payload, response.id)
    expect(bodies.length).toBeGreaterThan(0)
    const all = bodies.join('\n')
    expect(all).not.toContain(user.username)
    for (const body of bodies) {
      const text = JSON.stringify(JSON.parse(body))
      expect(text).not.toMatch(/"(user|userId|username|responseId|response_id|account)"\s*:/)
    }
  })

  it('Regenerate re-queues a ready report, and resetting the response deletes it', async () => {
    process.env.AI_PROVIDER = 'standin'
    process.env.EMBED_PROVIDER = 'standin'
    const { response } = await submitWith(UOFT, '4')
    await generateReport(payload, response.id)
    expect(await queueReport(payload, response.id)).toBe(false) // ready: left alone
    expect(await queueReport(payload, response.id, { force: true })).toBe(true)
    expect((await getReportFor(payload, response.id))!.status).toBe('queued')
    await generateReport(payload, response.id)
    const report = (await getReportFor(payload, response.id))!
    expect(report.status).toBe('ready')
    expect(report.attempts).toBe(2)
    // All rated 4: growth goals are framed as stretch goals.
    const content = report.content as ReportContent
    expect(Object.values(content.areas).every((a) => a!.growthMode === 'stretch')).toBe(true)

    const req = { payload, user: { ...admin, collection: 'users' } } as unknown as PayloadRequest
    expect(await resetResponse(payload, response.id, req)).toBe(true)
    expect(await getReportFor(payload, response.id)).toBeNull()
    // A job left in the queue for a reset response does nothing.
    expect((await generateReport(payload, response.id)).status).toBe('skipped')
  })

  it('staff can read reports through the API, participants cannot', async () => {
    const { user, response } = await submitWith(UOFT, '2')
    const report = (await getReportFor(payload, response.id))!
    const asUser = (u: User) => ({ user: { ...u, collection: 'users' } }) as unknown as PayloadRequest
    await expect(
      payload.findByID({ collection: 'reports', id: report.id, overrideAccess: false, req: asUser(user) }),
    ).rejects.toThrow()
    const staff = await payload.findByID({ collection: 'reports', id: report.id, overrideAccess: false, req: asUser(admin) })
    expect(staff.id).toBe(report.id)
  })
})
