/**
 * How a source may be named in feedback text: "Evans et al. (2024)", "Silva and Evans (2020)",
 * "NSERC (n.d.)". Authors in the library are "Surname, Given; Surname, Given; …" or an
 * organization name. No authors → no label (the model refers to the work by its subject).
 */
export function sourceLabel(authors: string | null, year: number | null): string | undefined {
  const names = (authors ?? '')
    .split(';')
    .map((a) => a.split(',')[0]!.trim())
    .filter(Boolean)
  if (!names.length) return undefined
  const when = year != null ? `(${year})` : '(n.d.)'
  if (names.length === 1) return `${names[0]} ${when}`
  if (names.length === 2) return `${names[0]} and ${names[1]} ${when}`
  return `${names[0]} et al. ${when}`
}
