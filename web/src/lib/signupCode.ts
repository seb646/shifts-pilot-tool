/**
 * Live formatting for signup codes as someone types: capitals, spaces become hyphens, no
 * doubled hyphens. The admin field and the participant signup form share it, so a code looks
 * the same in both places. Trimming happens on save (normalizeCode in collections/SignupCodes).
 * Client-safe: no server imports.
 */
export const formatCodeAsTyped = (value: string) =>
  value.toUpperCase().replace(/\s+/g, '-').replace(/-{2,}/g, '-')

/** Example shown in both code fields. */
export const CODE_EXAMPLE = 'PILOT-0227'
