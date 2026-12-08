/**
 * APA 7 reference lines built from the library's metadata. The library has no volume,
 * issue or page numbers, so references end at the journal or publisher, then the DOI or URL.
 * Titles are shown as stored (APA's sentence case is not applied automatically, since that
 * would lower-case proper nouns).
 */

export type ApaSource = {
  authors: string | null
  year: number | null
  title: string
  /** Journal for articles; book title for chapters; publisher or site for standalone works. */
  publication?: string | null
  /** Zotero item type, e.g. journalArticle, book, bookSection, webpage. */
  itemType?: string | null
  href: string | null
}

export type ApaSegment = { text: string; italic?: boolean }

/** Item types that are part of a larger work: title plain, container in italics. */
const PART_OF_A_WHOLE = new Set([
  'journalArticle',
  'magazineArticle',
  'newspaperArticle',
  'conferencePaper',
  'bookSection',
  'encyclopediaArticle',
  'blogPost',
])

/** "Jean-Paul" → "J.-P.", "R." → "R." */
const initialOf = (name: string) =>
  name
    .split('-')
    .filter(Boolean)
    .map((part) => `${Array.from(part)[0]!.toUpperCase()}.`)
    .join('-')

/** "Del Fiol, Guilherme R." → "Del Fiol, G. R."; a name without a comma (an organization) stays as is. */
export function apaAuthor(name: string): string {
  const comma = name.indexOf(',')
  if (comma < 0) return name.trim()
  const family = name.slice(0, comma).trim()
  const given = name
    .slice(comma + 1)
    .trim()
    .split(/[\s.]+/)
    .filter(Boolean)
    .map(initialOf)
    .join(' ')
  return given ? `${family}, ${given}` : family
}

/** APA 7 author list: "A", "A, & B", "A, B, & C", up to 20; beyond that the first 19, ". . .", the last. */
export function apaAuthors(authors: string | null | undefined): string | null {
  const names = (authors ?? '')
    .split(';')
    .map((n) => n.trim())
    .filter(Boolean)
    .map(apaAuthor)
  if (!names.length) return null
  if (names.length === 1) return names[0]!
  if (names.length > 20) return `${names.slice(0, 19).join(', ')}, . . . ${names[names.length - 1]}`
  return `${names.slice(0, -1).join(', ')}, & ${names[names.length - 1]}`
}

/** Adds a closing period unless the text already ends in . ? or ! */
const closed = (text: string) => (/[.?!]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`)

export function apaReference(src: ApaSource): ApaSegment[] {
  const authors = apaAuthors(src.authors)
  const date = `(${src.year ?? 'n.d.'}).`
  const isPart = src.itemType != null && PART_OF_A_WHOLE.has(src.itemType)
  const publication = src.publication?.trim() || null
  const title: ApaSegment = { text: closed(src.title), italic: !isPart }

  const out: ApaSegment[] = []
  if (authors) {
    out.push({ text: `${closed(authors)} ${date} ` }, title)
  } else {
    // No author: the title moves to the author position.
    out.push(title, { text: ` ${date}` })
  }
  if (publication) {
    if (src.itemType === 'bookSection') out.push({ text: ' In ' }, { text: publication, italic: true }, { text: '.' })
    else if (isPart) out.push({ text: ' ' }, { text: publication, italic: true }, { text: '.' })
    // A site name that repeats the author is left out, as APA asks.
    else if (publication !== src.authors?.trim()) out.push({ text: ` ${closed(publication)}` })
  }
  return out
}

/** The same reference as plain text, with the DOI or URL at the end. */
export function apaReferenceText(src: ApaSource): string {
  const text = apaReference(src)
    .map((s) => s.text)
    .join('')
  return src.href ? `${text} ${src.href}` : text
}
