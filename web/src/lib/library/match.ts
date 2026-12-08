/**
 * Matches spreadsheet rows to PDF files. Pure: takes file names, returns a match per row.
 *
 * Passes, strongest first (a file is used by one row only):
 *   1. the row's File Name column, or a "listed as Smith et al 2025a" note;
 *   2. the file name at the end of the row's URL (policy PDFs saved under their own name);
 *   3. an author–year key built like the team's file names: "Bauer 2014",
 *      "Bauer and Scheim 2019", "Abrams et al 2020" (also "&", and a/b/c suffixes);
 *   4. the same key with the year one off (online vs print year), or the first author's
 *      surname anywhere in the name with the same year;
 *   5. for web pages saved as PDFs, the words of the title and URL against the file name,
 *      assigned one-to-one, best pair first.
 * Passes 4 and 5 are reported as "check" so someone confirms them.
 */
import type { LibraryRow } from './rows'

export type MatchHow = 'fileName' | 'listedAs' | 'url' | 'authorYear' | 'nearYear' | 'surname' | 'title'
export type FileMatch = { file: string | null; how: MatchHow | null; problem?: string }

/** Matches someone should look at before trusting. */
export const WEAK_MATCHES = new Set<MatchHow>(['nearYear', 'surname', 'title'])

const STOP = new Set(['the', 'of', 'and', 'in', 'for', 'a', 'an', 'to', 'on', 'pdf', 'en', 'eng', 'with'])

/** Lower-case, accents removed, "&" → "and", punctuation removed. */
export function nameKey(name: string): string {
  return name
    .replace(/\.pdf$/i, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‐‑–—]/g, '-')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[,.;:_()'’"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export const baseName = (path: string) => path.split(/[\\/]/).pop()!

function surnames(authors: string | null): string[] {
  if (!authors) return []
  return authors
    .split(';')
    .map((a) => a.split(',')[0]!.trim())
    .filter(Boolean)
}

/** The keys a team member would have used to name this row's file. */
export function authorYearKeys(row: Pick<LibraryRow, 'authors' | 'year'>, year = row.year): string[] {
  const names = surnames(row.authors).map(nameKey)
  if (!names.length || !year) return []
  const [first, second] = names
  // Corporate authors ("Government of Canada, Canadian Institutes of Health Research") are
  // named in full, not by the part before the comma.
  if (names.length === 1) return [`${first} ${year}`, `${nameKey(row.authors!)} ${year}`]
  if (names.length === 2) return [`${first} and ${second} ${year}`, `${first} et al ${year}`]
  return [`${first} et al ${year}`]
}

/** Word stems (first 5 letters) for fuzzy title matching: "guide" ≈ "guidelines". */
const stems = (s: string) =>
  new Set(
    nameKey(s)
      .split(/[\s\-/]+/)
      .filter((w) => w && !STOP.has(w) && (w.length > 1 || /\d/.test(w)))
      .map((w) => w.slice(0, 5)),
  )

const urlWords = (url: string | null) => {
  if (!url) return ''
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean)
    return decodeURIComponent(parts.slice(-2).join(' ')).replace(/\.(aspx|html?|pdf)$/i, '')
  } catch {
    return ''
  }
}

const urlFileName = (url: string | null) => {
  if (!url) return null
  try {
    const last = new URL(url).pathname.split('/').pop() ?? ''
    return /\.pdf$/i.test(last) ? decodeURIComponent(last) : null
  } catch {
    return null
  }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function matchFiles(rows: LibraryRow[], files: string[]): Map<LibraryRow, FileMatch> {
  const result = new Map<LibraryRow, FileMatch>()
  const byKey = new Map<string, string[]>()
  for (const file of files) {
    const key = nameKey(baseName(file))
    byKey.set(key, [...(byKey.get(key) ?? []), file])
  }
  const keys = [...byKey.keys()]
  const used = new Set<string>()
  const free = (list: string[]) => [...new Set(list)].filter((f) => !used.has(f))
  const exact = (key: string) => free(byKey.get(key) ?? [])
  const done = (row: LibraryRow) => Boolean(result.get(row)?.file)
  const claim = (row: LibraryRow, file: string, how: MatchHow) => {
    used.add(file)
    result.set(row, { file, how })
  }
  /** Claims the only free candidate; records ambiguity when there are several. */
  const claimOne = (row: LibraryRow, candidates: string[], how: MatchHow) => {
    const hits = free(candidates)
    if (hits.length === 1) claim(row, hits[0]!, how)
    else if (hits.length > 1)
      result.set(row, {
        file: null,
        how: null,
        problem: `Several files fit (${hits.map(baseName).join(', ')}); put the right one in File Name.`,
      })
    return hits.length === 1
  }
  const withSuffix = (key: string) => [
    ...exact(key),
    ...keys.filter((k) => new RegExp(`^${escapeRe(key)}[a-z]$`).test(k)).flatMap(exact),
  ]

  // 1. Explicit names.
  for (const row of rows) {
    for (const [name, how] of [
      [row.fileName, 'fileName'],
      [row.listedAs, 'listedAs'],
    ] as const) {
      if (name && claimOne(row, exact(nameKey(baseName(name))), how)) break
    }
  }
  // 2. URL file name.
  for (const row of rows) {
    const name = urlFileName(row.url)
    if (!done(row) && name) claimOne(row, exact(nameKey(name)), 'url')
  }
  // 3. Author and year.
  for (const row of rows) {
    if (done(row) || row.fileName) continue
    claimOne(row, authorYearKeys(row).flatMap(withSuffix), 'authorYear')
  }
  // 4. Year one off, or surname anywhere with the same year (also for a File Name that
  //    doesn't exist, e.g. "Crosschild et al 2026.pdf" when the file says 2025).
  for (const row of rows) {
    if (done(row) || !row.year) continue
    const fromName = row.fileName ? [nameKey(baseName(row.fileName)).replace(/ \d{4}[a-z]?$/, '')] : []
    const near = [row.year - 1, row.year + 1].flatMap((y) => [
      ...authorYearKeys(row, y).flatMap(withSuffix),
      ...fromName.flatMap((base) => withSuffix(`${base} ${y}`)),
    ])
    if (near.length && claimOne(row, near, 'nearYear')) continue
    const surname = surnames(row.authors)[0]
    if (surname && row.type === 'pdf') {
      const s = nameKey(surname)
      const re = new RegExp(`(^|\\s)${escapeRe(s)}(\\s|$).*\\b${row.year}[a-z]?$`)
      claimOne(row, keys.filter((k) => re.test(k)).flatMap(exact), 'surname')
    }
  }
  // 5. Web pages saved as PDFs: title and URL words, one-to-one.
  const pages = rows.filter((r) => !done(r) && r.type === 'web' && r.expectsFile && !r.fileName)
  const pairs: { row: LibraryRow; file: string; score: number }[] = []
  for (const row of pages) {
    const title = stems(`${row.title} ${row.authors ?? ''}`)
    const all = new Set([...title, ...stems(urlWords(row.url))])
    for (const file of files.filter((f) => !used.has(f))) {
      const words = stems(baseName(file))
      if (!words.size) continue
      const fileCovered = [...words].filter((w) => all.has(w)).length / words.size
      const titleCovered = [...title].filter((w) => words.has(w)).length / (title.size || 1)
      if (Math.max(fileCovered, titleCovered) < 0.5) continue
      const score = (2 * fileCovered * titleCovered) / (fileCovered + titleCovered || 1)
      pairs.push({ row, file, score })
    }
  }
  // Greedy best pair first, then swap any two assignments that fit better the other way
  // round (two pages about accommodation can each look closest to the other's file).
  pairs.sort((a, b) => b.score - a.score)
  const scoreOf = new Map(pairs.map((p) => [`${p.row.origin}|${p.file}`, p.score]))
  const pairScore = (row: LibraryRow, file: string) => scoreOf.get(`${row.origin}|${file}`) ?? -1
  const assigned = new Map<LibraryRow, string>()
  const taken = new Set<string>()
  for (const { row, file } of pairs) {
    if (!assigned.has(row) && !taken.has(file)) {
      assigned.set(row, file)
      taken.add(file)
    }
  }
  for (let improved = true, rounds = 0; improved && rounds < 20; rounds++) {
    improved = false
    const list = [...assigned]
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [ra, fa] = list[i]!
        const [rb, fb] = list[j]!
        const now = pairScore(ra, fa) + pairScore(rb, fb)
        const swapped = pairScore(ra, fb) + pairScore(rb, fa)
        if (pairScore(ra, fb) >= 0 && pairScore(rb, fa) >= 0 && swapped > now + 1e-9) {
          assigned.set(ra, fb)
          assigned.set(rb, fa)
          list[i] = [ra, fb]
          list[j] = [rb, fa]
          improved = true
        }
      }
    }
  }
  for (const [row, file] of assigned) claim(row, file, 'title')

  for (const row of rows) {
    if (done(row)) continue
    const previous = result.get(row)?.problem
    const problem =
      previous ??
      (row.fileName
        ? `No file named “${row.fileName}”.`
        : row.expectsFile
          ? 'No matching PDF found.'
          : undefined)
    result.set(row, { file: null, how: null, ...(problem ? { problem } : {}) })
  }
  return result
}
