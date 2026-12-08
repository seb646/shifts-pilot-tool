/**
 * Retrieval test: for each Draft 3 question (or matrix row) with citations, does a search
 * built from its text return at least one of the cited documents in the top 10?
 *
 * Citation labels are resolved to library documents by the team's naming ("Miller 2025",
 * "Bauer and Scheim 2019", "Listman et al. 2024") or, for labels like "CIHR IDP", by their
 * words appearing in the document's title, file name or authors.
 */
import type { Payload } from 'payload'

import { authorYearKeys, nameKey } from '@/lib/library/match'
import type { AreaKey } from '@/lib/library/rows'
import { loadSurveyTree, getPublishedVersionId } from '@/lib/survey/versions'
import type { Citation } from '@/lib/survey/types'

import { search } from './search'

export type LibraryDoc = {
  id: number
  title: string
  authors: string | null
  year: number | null
  filename: string | null
}

const STOP = new Set(['the', 'of', 'and', 'in', 'for', 'a', 'an', 'to', 'on', 'et', 'al'])
const stems = (s: string) =>
  nameKey(s)
    .split(/[\s\-/]+/)
    .filter((w) => w && !STOP.has(w) && !/^\d{4}[a-z]?$/.test(w))
    .map((w) => w.slice(0, 5))

/** The library documents a Draft 3 citation label refers to (empty if it isn't in the library). */
export function resolveCitation(label: string, docs: LibraryDoc[]): LibraryDoc[] {
  const key = nameKey(label)
  const authorYear = key.match(/^(.+?) (\d{4})[a-z]?$/)
  if (authorYear) {
    const [, names, y] = authorYear
    const year = Number(y)
    // The team's file names are the labels ("Miller 2025.pdf"); otherwise build the label
    // from the authors, allowing the online/print year to differ by one.
    const hits = docs.filter(
      (d) =>
        (d.filename != null && nameKey(d.filename) === key) ||
        (d.year != null &&
          Math.abs(d.year - year) <= 1 &&
          authorYearKeys(d).includes(`${names} ${d.year}`)),
    )
    if (hits.length) return hits
  }
  const want = stems(label)
  if (!want.length) return []
  return docs.filter((d) => {
    const have = new Set(stems(`${d.title} ${d.filename ?? ''} ${d.authors ?? ''}`))
    return want.every((w) => have.has(w))
  })
}

export type RetrievalCase = {
  key: string
  section: AreaKey
  query: string
  labels: string[]
  expected: LibraryDoc[]
  unresolved: string[]
  rank: number | null
  top: { title: string; score: number; scope: string }[]
}

const SECTION_KEYS: Record<string, AreaKey> = {
  team: 'team',
  design: 'design',
  data: 'data',
  dissemination: 'dissemination',
  grants: 'grants',
}

export async function runRetrievalTest(payload: Payload, docs: LibraryDoc[]): Promise<RetrievalCase[]> {
  const versionId = await getPublishedVersionId(payload)
  if (!versionId) throw new Error('No published survey version.')
  const tree = await loadSurveyTree(payload, versionId)
  const cases: Omit<RetrievalCase, 'rank' | 'top'>[] = []
  const add = (key: string, section: AreaKey, query: string, citations: Citation[] | undefined) => {
    const labels = (citations ?? []).map((c) => c.label)
    if (!labels.length) return
    const resolved = labels.map((l) => ({ label: l, docs: resolveCitation(l, docs) }))
    cases.push({
      key,
      section,
      query,
      labels,
      expected: [...new Map(resolved.flatMap((r) => r.docs).map((d) => [d.id, d])).values()],
      unresolved: resolved.filter((r) => !r.docs.length).map((r) => r.label),
    })
  }
  for (const section of tree.sections) {
    const area = SECTION_KEYS[section.key]
    if (!area) continue
    for (const q of section.questions) {
      if (q.archived) continue
      const items = (q.items ?? []).filter((i) => !i.archived)
      add(q.key, area, [q.label, q.prompt, ...items.map((i) => i.text)].filter(Boolean).join('\n'), q.citations)
      for (const item of items) add(`${q.key}.${item.key}`, area, `${q.label ?? ''}: ${item.text}`, item.citations)
    }
  }
  const results: RetrievalCase[] = []
  for (const c of cases) {
    if (!c.expected.length) {
      results.push({ ...c, rank: null, top: [] })
      continue
    }
    const hits = await search(payload, c.query, { sectionKey: c.section, institution: 'uoft', limit: 10 })
    const expectedIds = new Set(c.expected.map((d) => d.id))
    const index = hits.findIndex((h) => expectedIds.has(h.documentId))
    results.push({
      ...c,
      rank: index >= 0 ? index + 1 : null,
      top: hits.slice(0, 3).map((h) => ({ title: h.document.title, score: h.score, scope: h.scope })),
    })
  }
  return results
}

export function retrievalMarkdown(cases: RetrievalCase[], model: string, when = new Date()): string {
  const tested = cases.filter((c) => c.expected.length)
  const hits = tested.filter((c) => c.rank != null)
  const top3 = tested.filter((c) => c.rank != null && c.rank <= 3)
  const pct = (n: number) => (tested.length ? `${Math.round((n / tested.length) * 100)}%` : '—')
  const unresolved = [...new Set(cases.flatMap((c) => c.unresolved))].sort()
  return [
    '# Retrieval test',
    '',
    `Run ${when.toISOString().slice(0, 16).replace('T', ' ')} UTC with embeddings from \`${model}\`.`,
    '',
    `**${hits.length} of ${tested.length} cited questions and rows (${pct(hits.length)}) have a cited source in the top 10; ${top3.length} (${pct(top3.length)}) in the top 3.** ${cases.length - tested.length} more cite only sources that aren't in the library.`,
    '',
    'Each case searches with the question’s (or row’s) own text, filtered to its area first, as the feedback pipeline will. Draft 3’s citation labels are not part of the query, so this measures retrieval alone; Phase 5 also adds the cited sources to the candidates directly.',
    '',
    '| Question | Cited | Rank | Top result |',
    '| --- | --- | --- | --- |',
    ...tested.map(
      (c) =>
        `| ${c.key} | ${c.labels.join('; ')} | ${c.rank ?? 'not in top 10'} | ${c.top[0] ? `${c.top[0].title.slice(0, 70)} (${c.top[0].score.toFixed(2)})` : '—'} |`,
    ),
    '',
    `## Citation labels not found in the library (${unresolved.length})`,
    '',
    ...(unresolved.length ? unresolved.map((l) => `- ${l}`) : ['- None']),
    '',
  ].join('\n')
}
