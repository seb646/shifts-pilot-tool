/**
 * Section-aware chunking of extracted text blocks. Pure.
 *
 * Chunks stay inside one section (blocks sharing a heading) and aim for 400–800 tokens, with
 * about 15% overlap between neighbouring chunks of the same section. Very short sections are
 * folded into the next one so a lone heading never becomes its own chunk. Each chunk keeps
 * the page it starts on, the page it ends on, and its section heading.
 */

export type ExtractedBlock = { text: string; page: number | null; heading: string | null }

export type Chunk = {
  ordinal: number
  text: string
  heading: string | null
  page: number | null
  pageEnd: number | null
  tokenCount: number
}

export const CHUNK = { min: 400, target: 600, max: 800, overlap: 0.15, tinySection: 120 }

/**
 * Rough token count. Cohere's tokenizer gives about 1.3 tokens per English word; academic
 * text with citations and numbers runs a little higher, so this errs on the long side.
 */
export const countTokens = (text: string) => Math.ceil(text.split(/\s+/).filter(Boolean).length * 1.35)

type Piece = { text: string; page: number | null; tokens: number }

/** Splits an over-long block at sentence ends, then at word boundaries if it must. */
function splitBlock(block: ExtractedBlock): Piece[] {
  const tokens = countTokens(block.text)
  if (tokens <= CHUNK.max) return [{ text: block.text, page: block.page, tokens }]
  const sentences = block.text.match(/[^.!?]+(?:[.!?]+["”’)\]]*\s*|$)/g) ?? [block.text]
  const pieces: Piece[] = []
  let current = ''
  for (const sentence of sentences) {
    const next = current ? `${current}${sentence}` : sentence
    if (countTokens(next) > CHUNK.target && current) {
      pieces.push({ text: current.trim(), page: block.page, tokens: countTokens(current) })
      current = sentence
    } else {
      current = next
    }
  }
  if (current.trim()) pieces.push({ text: current.trim(), page: block.page, tokens: countTokens(current) })
  // A single "sentence" longer than the limit (a table, a list without full stops).
  return pieces.flatMap((p) => {
    if (p.tokens <= CHUNK.max) return [p]
    const words = p.text.split(/\s+/)
    const per = Math.floor(CHUNK.target / 1.35)
    const out: Piece[] = []
    for (let i = 0; i < words.length; i += per) {
      const text = words.slice(i, i + per).join(' ')
      out.push({ text, page: p.page, tokens: countTokens(text) })
    }
    return out
  })
}

/** The tail of a chunk carried into the next one: whole sentences, about 15% of the target. */
function overlapTail(pieces: Piece[]): Piece[] {
  const budget = Math.round(CHUNK.target * CHUNK.overlap)
  const last = pieces[pieces.length - 1]
  if (!last) return []
  const sentences = last.text.match(/[^.!?]+(?:[.!?]+["”’)\]]*\s*|$)/g) ?? [last.text]
  const tail: string[] = []
  let tokens = 0
  for (let i = sentences.length - 1; i >= 0; i--) {
    const t = countTokens(sentences[i]!)
    if (tokens + t > budget) break
    tail.unshift(sentences[i]!)
    tokens += t
  }
  if (!tail.length) return []
  const text = tail.join('').trim()
  return [{ text, page: last.page, tokens: countTokens(text) }]
}

type Section = { heading: string | null; blocks: ExtractedBlock[] }

function sections(blocks: ExtractedBlock[]): Section[] {
  const out: Section[] = []
  for (const block of blocks) {
    const text = block.text.trim()
    if (!text) continue
    const last = out[out.length - 1]
    if (last && last.heading === block.heading) last.blocks.push({ ...block, text })
    else out.push({ heading: block.heading, blocks: [{ ...block, text }] })
  }
  // Fold tiny sections forward, keeping their heading as a line of text.
  const merged: Section[] = []
  for (let i = 0; i < out.length; i++) {
    const section = out[i]!
    const tokens = section.blocks.reduce((n, b) => n + countTokens(b.text), 0)
    const next = out[i + 1]
    if (tokens < CHUNK.tinySection && next) {
      const lead = section.heading
        ? [{ text: section.heading, page: section.blocks[0]!.page, heading: next.heading }]
        : []
      next.blocks.unshift(...lead, ...section.blocks)
      continue
    }
    merged.push(section)
  }
  return merged
}

export function chunkBlocks(blocks: ExtractedBlock[]): Chunk[] {
  const chunks: Chunk[] = []
  const emit = (pieces: Piece[], heading: string | null) => {
    const text = pieces.map((p) => p.text).join('\n\n')
    const pages = pieces.map((p) => p.page).filter((p): p is number => p != null)
    chunks.push({
      ordinal: chunks.length,
      text,
      heading,
      page: pages.length ? Math.min(...pages) : null,
      pageEnd: pages.length ? Math.max(...pages) : null,
      tokenCount: countTokens(text),
    })
  }

  for (const section of sections(blocks)) {
    const pieces = section.blocks.flatMap(splitBlock)
    let current: Piece[] = []
    let tokens = 0
    let fresh = 0 // tokens in `current` that aren't overlap from the previous chunk
    for (const piece of pieces) {
      if (tokens + piece.tokens > CHUNK.max && fresh > 0) {
        emit(current, section.heading)
        current = overlapTail(current)
        tokens = current.reduce((n, p) => n + p.tokens, 0)
        fresh = 0
      }
      current.push(piece)
      tokens += piece.tokens
      fresh += piece.tokens
      if (tokens >= CHUNK.target) {
        emit(current, section.heading)
        current = overlapTail(current)
        tokens = current.reduce((n, p) => n + p.tokens, 0)
        fresh = 0
      }
    }
    if (fresh > 0) {
      // A short remainder joins the previous chunk of the same section when it fits.
      const prev = chunks[chunks.length - 1]
      const remainder = current.slice(current.length - countFresh(current, fresh))
      const remainderTokens = remainder.reduce((n, p) => n + p.tokens, 0)
      if (
        prev &&
        prev.heading === section.heading &&
        remainderTokens < CHUNK.min / 2 &&
        prev.tokenCount + remainderTokens <= CHUNK.max
      ) {
        prev.text = `${prev.text}\n\n${remainder.map((p) => p.text).join('\n\n')}`
        prev.tokenCount = countTokens(prev.text)
        const pages = remainder.map((p) => p.page).filter((p): p is number => p != null)
        if (pages.length) prev.pageEnd = Math.max(prev.pageEnd ?? 0, ...pages)
      } else {
        emit(current, section.heading)
      }
    }
  }
  return chunks
}

/** How many pieces at the end of `current` make up `fresh` tokens (the rest is overlap). */
function countFresh(current: Piece[], fresh: number): number {
  let n = 0
  let tokens = 0
  for (let i = current.length - 1; i >= 0 && tokens < fresh; i--) {
    tokens += current[i]!.tokens
    n++
  }
  return n
}
