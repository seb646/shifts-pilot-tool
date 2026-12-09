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

// No 0/O, 1/I/L or 5/S, so a code read off a projector screen can't be misread.
const CODE_CHARS = 'ABCDEFGHJKMNPQRTUVWXYZ2346789'

/** A new code for "Leave blank to generate", e.g. "SHIFTS-K7QX". */
export function generateCode(length = 4) {
  const bytes = new Uint32Array(length)
  globalThis.crypto.getRandomValues(bytes)
  return `SHIFTS-${Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('')}`
}
