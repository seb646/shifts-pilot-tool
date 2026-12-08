import type { ExtractedBlock } from './chunk'

/** What the ingest service returns for a PDF or a web page. */
export type Extraction = {
  title: string | null
  pageCount: number
  textHash: string
  stats: Record<string, number>
  blocks: (ExtractedBlock & { ocr: boolean })[]
  finalUrl?: string
}

/** A document the ingest service couldn't process; the message is shown to admins as is. */
export class ExtractionFailed extends Error {
  name = 'ExtractionFailed'
}

const base = () => (process.env.INGEST_URL || 'http://localhost:8000').replace(/\/$/, '')

async function call(path: string, init: RequestInit): Promise<Extraction> {
  let res: Response
  try {
    res = await fetch(`${base()}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${process.env.INGEST_TOKEN ?? ''}` },
      // The longest documents (700-page handbooks, scanned chapters) take a few minutes.
      signal: AbortSignal.timeout(15 * 60_000),
    })
  } catch (err) {
    throw new Error(
      `The ingest service is unreachable at ${base()} (${(err as Error).message}). Is the ingest container running?`,
    )
  }
  if (res.ok) return (await res.json()) as Extraction
  const detail = await res
    .json()
    .then((b: { detail?: unknown }) => (typeof b.detail === 'string' ? b.detail : null))
    .catch(() => null)
  if (res.status === 401)
    throw new Error('The ingest service rejected INGEST_TOKEN; it must match in web and ingest.')
  if (res.status === 422 || res.status === 413)
    throw new ExtractionFailed(detail ?? 'The ingest service could not read this document.')
  throw new Error(`The ingest service failed (HTTP ${res.status}${detail ? `: ${detail}` : ''}).`)
}

export function extractPdf(bytes: Uint8Array, filename: string): Promise<Extraction> {
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: 'application/pdf' }), filename)
  return call('/extract/pdf', { method: 'POST', body: form })
}

export function extractUrl(url: string): Promise<Extraction> {
  return call('/extract/url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
}
