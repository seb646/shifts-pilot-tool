/**
 * Display names for the institution codes stored on accounts, responses and results-page
 * resources. Always the full name ("University of Toronto", not "U of T"). Client-safe.
 */
export const INSTITUTION_LABELS: Record<string, string> = {
  uoft: 'University of Toronto',
  york: 'York University',
  other: 'Other',
}

/** The display name for a stored code, the code itself if unknown, or null when empty. */
export const institutionLabel = (code: string | null | undefined) =>
  code ? (INSTITUTION_LABELS[code] ?? code) : null
