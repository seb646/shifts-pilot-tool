/**
 * The two fixed answer scales from Draft 3. Values are stable identifiers stored in Answers;
 * labels are what participants see. Scoring (Phase 3) maps '1'–'5' to points and excludes
 * 'unsure' and 'na'.
 */

export type ScaleKey = 'withNA' | 'noNA'
export type ScaleValue = 'unsure' | 'na' | '1' | '2' | '3' | '4' | '5'

export type ScaleOption = { value: ScaleValue; label: string }

const UNSURE: ScaleOption = { value: 'unsure', label: 'Unsure' }
const NA: ScaleOption = { value: 'na', label: 'Not applicable to my research' }
const RATINGS: ScaleOption[] = [
  { value: '1', label: 'I don’t do this currently' },
  { value: '2', label: 'I’m learning to do this' },
  { value: '3', label: 'I do this sometimes' },
  { value: '4', label: 'I do this consistently' },
  { value: '5', label: 'I’m leading and/or innovating in this area' },
]

export const SCALES: Record<ScaleKey, ScaleOption[]> = {
  withNA: [UNSURE, NA, ...RATINGS],
  noNA: [UNSURE, ...RATINGS],
}

export const SCALE_KEYS = Object.keys(SCALES) as ScaleKey[]

export const isScaleKey = (value: unknown): value is ScaleKey =>
  typeof value === 'string' && value in SCALES

export const scaleValues = (scale: ScaleKey): string[] => SCALES[scale].map((o) => o.value)

export const YES_NO_OPTIONS = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
]
