/**
 * Stand-in embeddings, used while there is no Cohere key (development, tests, CI).
 *
 * Feature hashing of word stems and word pairs into the same 1024 dimensions as the real
 * model, L2-normalized. It is lexical (shared words, not meaning), so retrieval quality is
 * only indicative, but the whole pipeline (storage, index, filters, widening) runs for real.
 * Chunks embedded this way are labelled `stand-in-hash-v1` and re-embedded with
 * `pnpm library:embed` once a key is set.
 */

export const STANDIN_MODEL = 'stand-in-hash-v1'

const STOPWORDS = new Set(
  `a about after all also an and any are as at be been being but by can could did do does for
  from had has have how i if in into is it its may more most my no not of on or other our
  should so some such than that the their them then there these they this those through to
  under up was we were what when where which while who will with would you your`.split(/\s+/),
)

function stem(word: string): string {
  return word
    .replace(/(ies)$/, 'y')
    .replace(/(ing|edly|ed|ly|ment|ness|ation|ations|s)$/, '')
    .slice(0, 12)
}

/** FNV-1a, 32-bit. */
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function standinEmbed(text: string, dimension: number): number[] {
  const vector = new Float64Array(dimension)
  const words = text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem)
  const counts = new Map<string, number>()
  words.forEach((w, i) => {
    counts.set(w, (counts.get(w) ?? 0) + 1)
    if (i > 0) counts.set(`${words[i - 1]} ${w}`, (counts.get(`${words[i - 1]} ${w}`) ?? 0) + 0.5)
  })
  for (const [feature, count] of counts) {
    const h = hash(feature)
    vector[h % dimension]! += (h & 0x80000000 ? -1 : 1) * (1 + Math.log(count))
  }
  const norm = Math.hypot(...vector) || 1
  return Array.from(vector, (v) => v / norm)
}

// --- Stand-in rerank and generation ---------------------------------------------------------
// Used with no Cohere key, so the whole feedback pipeline (retrieval, validation, storage,
// the results page) runs in development, tests and CI. The text is clearly marked as stand-in.

export const STANDIN_RERANK_MODEL = 'stand-in-rerank-v1'
export const STANDIN_GENERATE_MODEL = 'stand-in-generate-v1'

const DIM = 1024
const cosine = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i]!, 0)

/** Word-overlap relevance, scaled into 0–1 like Cohere's scores. */
export function standinRerank(query: string, passages: string[], topN: number) {
  const q = standinEmbed(query, DIM)
  return passages
    .map((p, index) => ({ index, score: Math.max(0, Math.min(1, cosine(q, standinEmbed(p, DIM)) * 3)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topN)
}

type Schema = {
  type?: string
  properties?: Record<string, Schema>
  required?: string[]
  items?: Schema
  enum?: unknown[]
  description?: string
}

const firstWords = (text: string, n: number) => {
  const words = text.replace(/\s+/g, ' ').trim().split(' ')
  return words.slice(0, n).join(' ') + (words.length > n ? '…' : '')
}

/**
 * Fills the request's JSON schema: text fields get a marked stand-in sentence quoting a
 * passage and citing it and the next one inline ("… [P1, P2]."), arrays of objects get two
 * entries.
 */
export function standinGenerate(request: {
  jsonSchema?: Record<string, unknown>
  documents?: { id: string; text: string }[]
}): string {
  const docs = request.documents ?? []
  let n = 0
  const fill = (schema: Schema, name: string): unknown => {
    if (schema.enum?.length) return schema.enum[0]
    switch (schema.type) {
      case 'object':
        return Object.fromEntries(
          Object.entries(schema.properties ?? {}).map(([key, s]) => [key, fill(s, key === 'text' ? name : key)]),
        )
      case 'array': {
        const items = schema.items ?? {}
        if (items.enum) return items.enum.slice(0, 2)
        if (items.type === 'string' && name === 'citations') return docs.slice(0, 2).map((d) => d.id)
        return [fill(items, name), fill(items, name)]
      }
      case 'string': {
        // Cites inline, as the prompts ask: the passage ids end the sentence that uses them.
        // Two passages each where there are two, as prompt v4 asks for at least two sources.
        const doc = docs[n++ % Math.max(docs.length, 1)]
        const other = docs.length > 1 ? docs[n++ % docs.length] : undefined
        const ids = [doc?.id, other?.id].filter((id, i, all): id is string => !!id && all.indexOf(id) === i)
        return `Stand-in text for ${name} (no Cohere key set)${doc ? `, drawing on: “${firstWords(doc.text, 14)}” [${ids.join(', ')}]` : ''}.`
      }
      case 'number':
      case 'integer':
        return 0
      case 'boolean':
        return false
      default:
        return null
    }
  }
  if (!request.jsonSchema) return 'Stand-in reply (no Cohere key set).'
  return JSON.stringify(fill(request.jsonSchema as Schema, 'root'))
}
