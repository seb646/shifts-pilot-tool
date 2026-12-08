/**
 * Turns library spreadsheet rows into document records, applying the "Citation selection"
 * rules from the build plan. Pure functions: no database, no files.
 *
 * Two spreadsheet layouts are supported, by header name:
 *   - the main list ("2026-11-05 RAG Library.xlsx"): Item Type, Publication Year, Author,
 *     Title, Publication Title, DOI, Url, Tag 1–4, File Name, Notes;
 *   - the policy list ("Document Library for RAG.xlsx"): one sheet per source
 *     (Tri-agency, U of T, York) with Title or Page title, URL, Agency, and a "PDF?" column.
 */

export const AREA_KEYS = ['team', 'design', 'data', 'dissemination', 'grants'] as const
export type AreaKey = (typeof AREA_KEYS)[number]
export type Institution = 'uoft' | 'york'
export type Licence = 'open_access' | 'tdm' | 'cc_by'

export type Cell = string | number | boolean | Date | null | undefined

export type LibraryRow = {
  /** Where the row came from, for reports: "file › sheet row 12". */
  origin: string
  sourceId: string
  type: 'pdf' | 'web'
  itemType: string | null
  title: string
  authors: string | null
  year: number | null
  publication: string | null
  doi: string | null
  url: string | null
  fileName: string | null
  /** A web page with "PDF? yes": a saved PDF of it should be in the files. */
  expectsFile: boolean
  areas: AreaKey[]
  licence: Licence | null
  institution: Institution | null
  /** Notes such as "listed as Smith et al 2025a" give the file's name. */
  listedAs: string | null
  notes: string[]
  decision: { action: 'import' } | { action: 'hold'; reason: string } | { action: 'skip'; reason: string }
}

const text = (value: Cell): string | null => {
  if (value == null) return null
  const s = String(value instanceof Date ? value.getFullYear() : value)
    .replace(/[ \s]+/g, ' ')
    .trim()
  return s && s.toLowerCase() !== 'n/a' ? s : null
}

const AREA_PATTERNS: [RegExp, AreaKey][] = [
  [/team|environment/, 'team'],
  [/design|methodol/, 'design'],
  [/analysis|data/, 'data'],
  [/dissemination|knowledge translation/, 'dissemination'],
  [/grant|reporting/, 'grants'],
]

/** One spreadsheet tag → an area key, a licence, "tool background", or nothing. */
export function classifyTag(raw: Cell):
  | { kind: 'area'; value: AreaKey }
  | { kind: 'licence'; value: Licence }
  | { kind: 'toolBackground' }
  | null {
  const tag = text(raw)?.toLowerCase()
  if (!tag) return null
  if (tag.startsWith('tool background')) return { kind: 'toolBackground' }
  if (tag === 'open access') return { kind: 'licence', value: 'open_access' }
  if (tag === 'tdm') return { kind: 'licence', value: 'tdm' }
  if (tag.replace(/[\s-]/g, '') === 'ccby') return { kind: 'licence', value: 'cc_by' }
  for (const [pattern, area] of AREA_PATTERNS) {
    if (pattern.test(tag)) return { kind: 'area', value: area }
  }
  return null
}

export const normalizeDoi = (doi: string | null) =>
  doi
    ? doi
        .trim()
        .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
        .replace(/^doi:\s*/i, '')
        .toLowerCase()
    : null

export const normalizeUrl = (url: string | null) => (url ? url.trim().replace(/\s+/g, '') : null)

const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120)

/** Stable identity for a row, so re-importing updates instead of duplicating. */
export function sourceIdFor(row: { doi: string | null; url: string | null; title: string; year: number | null }) {
  if (row.doi) return `doi:${row.doi}`
  if (row.url) return `url:${row.url.replace(/^https?:\/\//, '').replace(/\/$/, '').toLowerCase()}`
  return `title:${slug(row.title)}${row.year ? `-${row.year}` : ''}`
}

const SKIP_NOTES = [/^removed\b/i, /^duplicate$/i]
const HOLD_NOTES = [/not open access\??/i]

/** Applies corrections the student team wrote in Notes, e.g. a wrong year or first author. */
function applyCorrections(row: { authors: string | null; year: number | null }, notes: string[]) {
  const applied: string[] = []
  for (const note of notes) {
    const year = note.match(/year error: should be (\d{4}) instead of (\d{4})/i)
    if (year) {
      row.year = Number(year[1])
      applied.push(`Year corrected to ${year[1]}.`)
    }
    const author = note.match(/(?:last name error|author correction): should be (.+?) instead of (.+?)$/i)
    if (author && row.authors) {
      const [, right, wrong] = author
      const first = row.authors.split(';')[0]!
      if (first.toLowerCase().includes(wrong!.trim().toLowerCase())) {
        row.authors = row.authors.replace(first, first.replace(new RegExp(escapeRe(wrong!.trim()), 'i'), right!.trim()))
        applied.push(`First author corrected to ${right!.trim()}.`)
      } else {
        applied.push(`Note not applied (first author doesn't match): ${note}`)
      }
    }
  }
  return applied
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const INSTITUTION_SHEETS: [RegExp, Institution][] = [
  [/^u ?of ?t\b|toronto/i, 'uoft'],
  [/^york/i, 'york'],
]

export type Sheet = { file: string; sheet: string; data: Cell[][] }

/** Parses every row of a sheet. Rows with no title are ignored. */
export function rowsFromSheet({ file, sheet, data }: Sheet): LibraryRow[] {
  const headerIndex = data.findIndex((r) => r.some((c) => text(c)))
  if (headerIndex < 0) return []
  const header = data[headerIndex]!.map((h) => text(h)?.toLowerCase() ?? '')
  const col = (...names: string[]) => {
    for (const name of names) {
      const i = header.indexOf(name)
      if (i >= 0) return i
    }
    return -1
  }
  const at = (row: Cell[], i: number) => (i >= 0 ? text(row[i]) : null)
  const c = {
    itemType: col('item type'),
    year: col('publication year', 'year'),
    author: col('author', 'authors'),
    agency: col('agency'),
    title: col('title', 'page title'),
    publication: col('publication title'),
    doi: col('doi'),
    url: col('url'),
    fileName: col('file name', 'filename'),
    notes: col('notes'),
    pdf: col('pdf?', 'saved to pdf?'),
    tags: header.flatMap((h, i) => (/^tag\b/.test(h) ? [i] : [])),
  }
  const institution = INSTITUTION_SHEETS.find(([re]) => re.test(sheet.trim()))?.[1] ?? null
  const isPolicyList = c.itemType < 0

  const rows: LibraryRow[] = []
  data.slice(headerIndex + 1).forEach((cells, index) => {
    const title = at(cells, c.title)
    if (!title) return
    const origin = `${file} › ${sheet} row ${headerIndex + index + 2}`
    const notes = (at(cells, c.notes) ?? '')
      .split(/\n+/)
      .map((n) => n.trim())
      .filter(Boolean)
    const itemType = at(cells, c.itemType)
    const yearText = at(cells, c.year)
    const row = {
      authors: at(cells, c.author) ?? at(cells, c.agency),
      year: yearText && /^\d{4}$/.test(yearText) ? Number(yearText) : null,
    }
    const corrections = applyCorrections(row, notes)

    const areas = new Set<AreaKey>()
    let licence: Licence | null = null
    let toolBackground = false
    for (const i of c.tags) {
      const tag = classifyTag(cells[i])
      if (tag?.kind === 'area') areas.add(tag.value)
      if (tag?.kind === 'licence') licence ??= tag.value
      if (tag?.kind === 'toolBackground') toolBackground = true
    }

    const pdfFlag = at(cells, c.pdf)?.toLowerCase()
    const type: LibraryRow['type'] =
      isPolicyList || itemType?.toLowerCase() === 'webpage' ? 'web' : 'pdf'
    const doi = normalizeDoi(at(cells, c.doi))
    const url = normalizeUrl(at(cells, c.url))
    const listedAs = notes.map((n) => n.match(/^listed as (.+)$/i)?.[1]?.trim()).find(Boolean) ?? null

    let decision: LibraryRow['decision'] = { action: 'import' }
    const skipNote = notes.find((n) => SKIP_NOTES.some((re) => re.test(n)))
    if (skipNote) decision = { action: 'skip', reason: `Marked “${skipNote}” in the spreadsheet.` }
    else if (toolBackground)
      decision = { action: 'skip', reason: 'Tagged Tool background (not cited in feedback).' }
    else {
      const holdNote = notes.find((n) => HOLD_NOTES.some((re) => re.test(n)))
      if (holdNote)
        decision = { action: 'hold', reason: `Marked “${holdNote}”: excluded until someone checks it.` }
    }

    rows.push({
      origin,
      sourceId: sourceIdFor({ doi, url, title, year: row.year }),
      type,
      itemType,
      title,
      authors: row.authors,
      year: row.year,
      publication: at(cells, c.publication),
      doi,
      url,
      fileName: at(cells, c.fileName),
      expectsFile: type === 'pdf' || pdfFlag === 'yes' || pdfFlag === 'y',
      areas: AREA_KEYS.filter((a) => areas.has(a)),
      licence,
      institution,
      listedAs,
      notes: [...notes.filter((n) => !/^[a-z]$/i.test(n)), ...corrections],
      decision,
    })
  })
  return rows
}
