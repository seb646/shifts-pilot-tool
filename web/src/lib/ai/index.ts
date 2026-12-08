/**
 * The only module that talks to Cohere: `embed`, `rerank` and `generate`, so the model or
 * provider can change in one place.
 *
 * Configuration (environment variables):
 *   COHERE_API_KEY        empty → stand-ins for all three (see standin.ts)
 *   COHERE_EMBED_MODEL    default embed-v4.0
 *   COHERE_RERANK_MODEL   default rerank-v5.0-fast
 *   COHERE_CHAT_MODEL     default command-a-03-2025 (generation)
 *   COHERE_BASE_URL       default https://api.cohere.com
 *   COHERE_MAX_ATTEMPTS   attempts per request on rate limits and outages, default 6
 *   EMBED_PROVIDER        "standin" forces stand-in embeddings even with a key (tests)
 *   AI_PROVIDER           "standin" forces stand-in rerank and generation even with a key
 */
import {
  STANDIN_GENERATE_MODEL,
  STANDIN_MODEL,
  STANDIN_RERANK_MODEL,
  standinEmbed,
  standinGenerate,
  standinRerank,
} from './standin'

/** Fixed by the database column (vector(1024)); embed-v4.0 is asked for this size. */
export const EMBED_DIMENSION = 1024
/** Cohere accepts at most 96 texts per embed call. */
const BATCH = 96
const maxAttempts = () => {
  const n = Number(process.env.COHERE_MAX_ATTEMPTS)
  return Number.isInteger(n) && n >= 1 ? n : 6
}

export type EmbedKind = 'document' | 'query'

export class AiError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(message)
    this.name = 'AiError'
  }
}

const standinSelected = () =>
  process.env.EMBED_PROVIDER === 'standin' || !process.env.COHERE_API_KEY?.trim()

/** The model new embeddings are made with; chunks store it so a change can be detected. */
export function embeddingModel(): string {
  return standinSelected() ? STANDIN_MODEL : (process.env.COHERE_EMBED_MODEL?.trim() || 'embed-v4.0')
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type FetchLike = typeof fetch

/** POSTs to Cohere, retrying rate limits, server errors and network failures with backoff. */
export async function cohereRequest<T>(
  path: string,
  body: unknown,
  { fetchImpl = fetch, signal }: { fetchImpl?: FetchLike; signal?: AbortSignal } = {},
): Promise<T> {
  const base = (process.env.COHERE_BASE_URL?.trim() || 'https://api.cohere.com').replace(/\/$/, '')
  let lastError: AiError | null = null
  const attempts = maxAttempts()
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let res: Response
    try {
      res = await fetchImpl(`${base}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.COHERE_API_KEY?.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Client-Name': 'shifts-tool',
        },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
      })
    } catch (err) {
      if (signal?.aborted) throw new AiError('The request to Cohere was stopped (time limit).', true)
      lastError = new AiError(`Couldn't reach Cohere (${(err as Error).message}).`, true)
      if (attempt < attempts) await sleep(backoff(attempt))
      continue
    }
    if (res.ok) return (await res.json()) as T
    const detail = await res
      .json()
      .then((b: { message?: string }) => b.message)
      .catch(() => undefined)
    if (res.status === 401)
      throw new AiError('Cohere rejected the API key (401). Check COHERE_API_KEY.')
    if (res.status === 429 || res.status >= 500) {
      lastError = new AiError(
        res.status === 429
          ? 'Cohere rate limit reached (429). Trial keys allow few calls per minute.'
          : `Cohere is unavailable (HTTP ${res.status}).`,
        true,
      )
      const retryAfter = Number(res.headers.get('retry-after'))
      if (attempt < attempts)
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : backoff(attempt))
      continue
    }
    throw new AiError(`Cohere returned HTTP ${res.status}${detail ? `: ${detail}` : ''}.`)
  }
  throw lastError ?? new AiError('Cohere request failed.', true)
}

/** 2s, 4s, 8s … up to 60s, with jitter. COHERE_BACKOFF_MS overrides the base (tests). */
const backoff = (attempt: number) => {
  const base = Number(process.env.COHERE_BACKOFF_MS) || 1000
  return Math.min(60_000, base * 2 ** attempt) * (0.75 + Math.random() / 2)
}

/**
 * Embeds texts for retrieval: `document` for library chunks, `query` for searches.
 * Returns one 1024-dimension vector per text, in order.
 */
export async function embed(
  texts: string[],
  kind: EmbedKind,
  options: { fetchImpl?: FetchLike } = {},
): Promise<{ model: string; vectors: number[][] }> {
  const model = embeddingModel()
  if (model === STANDIN_MODEL) {
    return { model, vectors: texts.map((t) => standinEmbed(t, EMBED_DIMENSION)) }
  }
  const vectors: number[][] = []
  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH)
    const res = await cohereRequest<{ embeddings?: { float?: number[][] } }>(
      '/v2/embed',
      {
        model,
        texts: batch,
        input_type: kind === 'document' ? 'search_document' : 'search_query',
        embedding_types: ['float'],
        truncate: 'END',
        // Only v4 models take a size; v3 English/multilingual models are 1024 already.
        ...(model.startsWith('embed-v4') ? { output_dimension: EMBED_DIMENSION } : {}),
      },
      options,
    )
    const floats = res.embeddings?.float
    if (!floats || floats.length !== batch.length)
      throw new AiError('Cohere returned an unexpected embed response.')
    if (floats[0]!.length !== EMBED_DIMENSION)
      throw new AiError(
        `${model} returns ${floats[0]!.length}-dimension vectors; the library needs ${EMBED_DIMENSION}. Use embed-v4.0 or a 1024-dimension model.`,
      )
    vectors.push(...floats)
  }
  return { model, vectors }
}


// --- Rerank and generation (Phase 5) ------------------------------------------------------

const aiStandin = () =>
  process.env.AI_PROVIDER === 'standin' || !process.env.COHERE_API_KEY?.trim()

/** The rerank model in use (stored on each report). */
export function rerankModel(): string {
  return aiStandin() ? STANDIN_RERANK_MODEL : process.env.COHERE_RERANK_MODEL?.trim() || 'rerank-v5.0-fast'
}

/** The generation model in use (stored on each report). */
export function generationModel(): string {
  return aiStandin() ? STANDIN_GENERATE_MODEL : process.env.COHERE_CHAT_MODEL?.trim() || 'command-a-03-2025'
}

export type RerankResult = { index: number; score: number }

/**
 * Orders passages by relevance to the query. Returns up to `topN` results, best first, each
 * with the passage's index in `passages` and a relevance score from 0 to 1.
 */
export async function rerank(
  query: string,
  passages: string[],
  topN: number,
  options: { fetchImpl?: FetchLike; signal?: AbortSignal } = {},
): Promise<{ model: string; results: RerankResult[] }> {
  const model = rerankModel()
  if (!passages.length) return { model, results: [] }
  if (model === STANDIN_RERANK_MODEL) return { model, results: standinRerank(query, passages, topN) }
  const res = await cohereRequest<{ results?: { index: number; relevance_score: number }[] }>(
    '/v2/rerank',
    { model, query, documents: passages, top_n: Math.min(topN, passages.length) },
    options,
  )
  if (!Array.isArray(res.results)) throw new AiError('Cohere returned an unexpected rerank response.')
  return {
    model,
    results: res.results
      .filter((r) => Number.isInteger(r.index) && r.index >= 0 && r.index < passages.length)
      .map((r) => ({ index: r.index, score: Number(r.relevance_score) })),
  }
}

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }
/** A passage the model may draw on. `id` is what it cites (e.g. "P3"). */
export type GenerateDocument = { id: string; text: string; title?: string }

export type GenerateRequest = {
  system: string
  messages: ChatMessage[]
  /**
   * Passages for the model. With `jsonSchema` they are written into the last user message
   * under their ids, because Cohere doesn't support JSON output together with its own
   * `documents` (RAG) mode; without a schema they go to Cohere as `documents`.
   */
  documents?: GenerateDocument[]
  /** JSON Schema for the reply (Cohere structured outputs). The reply is parsed as JSON. */
  jsonSchema?: Record<string, unknown>
  temperature?: number
  maxTokens?: number
}

export type GenerateResult = {
  model: string
  text: string
  /** The parsed reply when a schema was given; null if it wasn't valid JSON. */
  json: unknown
  finishReason: string | null
  usage: { inputTokens: number | null; outputTokens: number | null }
}

/** Writes passages as a block the prompt can refer to: `[P1] Title\ntext`. */
export const passagesBlock = (documents: GenerateDocument[]) =>
  documents
    .map((d) => `[${d.id}]${d.title ? ` ${d.title}` : ''}\n${d.text.trim()}`)
    .join('\n\n')

const parseJson = (text: string): unknown => {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    return JSON.parse(trimmed)
  } catch {
    return null
  }
}

/** One chat completion. Retries rate limits and outages (see cohereRequest). */
export async function generate(
  request: GenerateRequest,
  options: { fetchImpl?: FetchLike; signal?: AbortSignal } = {},
): Promise<GenerateResult> {
  const model = generationModel()
  const messages: ChatMessage[] = [{ role: 'system', content: request.system }, ...request.messages]
  const docs = request.documents ?? []
  if (docs.length && request.jsonSchema) {
    const last = messages[messages.length - 1]!
    messages[messages.length - 1] = {
      ...last,
      content: `${last.content}\n\n<passages>\n${passagesBlock(docs)}\n</passages>`,
    }
  }
  if (model === STANDIN_GENERATE_MODEL) {
    const text = standinGenerate(request)
    return {
      model,
      text,
      json: request.jsonSchema ? parseJson(text) : null,
      finishReason: 'COMPLETE',
      usage: { inputTokens: null, outputTokens: null },
    }
  }
  const res = await cohereRequest<{
    finish_reason?: string
    message?: { content?: { type: string; text?: string }[] }
    usage?: { billed_units?: { input_tokens?: number; output_tokens?: number } }
  }>(
    '/v2/chat',
    {
      model,
      messages,
      ...(docs.length && !request.jsonSchema
        ? { documents: docs.map((d) => ({ id: d.id, data: { title: d.title ?? '', snippet: d.text } })) }
        : {}),
      ...(request.jsonSchema ? { response_format: { type: 'json_object', schema: request.jsonSchema } } : {}),
      temperature: request.temperature ?? 0.3,
      ...(request.maxTokens ? { max_tokens: request.maxTokens } : {}),
    },
    options,
  )
  const text = (res.message?.content ?? [])
    .filter((c) => c.type === 'text')
    .map((c) => c.text ?? '')
    .join('')
  return {
    model,
    text,
    json: request.jsonSchema ? parseJson(text) : null,
    finishReason: res.finish_reason ?? null,
    usage: {
      inputTokens: res.usage?.billed_units?.input_tokens ?? null,
      outputTokens: res.usage?.billed_units?.output_tokens ?? null,
    },
  }
}

export { STANDIN_GENERATE_MODEL, STANDIN_MODEL, STANDIN_RERANK_MODEL }
