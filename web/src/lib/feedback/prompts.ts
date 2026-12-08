/**
 * Prompt files live in content/prompts/<name>.<version>.md (version from
 * FEEDBACK_PROMPT_VERSION, default v4). A file is split on "## <block>" headings; text
 * before the first heading is editor notes and is never sent. {{placeholders}} are filled
 * here, and an unknown or unfilled placeholder is an error, so a typo can't reach Cohere.
 */
import fs from 'node:fs'
import path from 'node:path'

import { bandLabel, type Band, type ItemScore } from '@/lib/scoring'
import { SCALES } from '@/lib/survey/scales'
import { contentDir } from '@/lib/survey/content'

export const promptVersion = () => process.env.FEEDBACK_PROMPT_VERSION?.trim() || 'v4'

export type PromptFile = Record<string, string>

export function parsePromptFile(source: string): PromptFile {
  const blocks: PromptFile = {}
  let current: string | null = null
  for (const line of source.split(/\r?\n/)) {
    const heading = line.match(/^## +(\S+)\s*$/)
    if (heading) {
      current = heading[1]!
      blocks[current] = ''
    } else if (current) {
      blocks[current] += `${line}\n`
    }
  }
  for (const key of Object.keys(blocks)) blocks[key] = blocks[key]!.trim()
  return blocks
}

const cache = new Map<string, PromptFile>()
export function loadPrompt(name: 'area' | 'priority', version = promptVersion()): PromptFile {
  const file = path.join(contentDir(), 'prompts', `${name}.${version}.md`)
  const cached = cache.get(file)
  if (cached && process.env.NODE_ENV === 'production') return cached
  if (!fs.existsSync(file)) throw new Error(`Prompt file not found: ${file}`)
  const parsed = parsePromptFile(fs.readFileSync(file, 'utf8'))
  cache.set(file, parsed)
  return parsed
}

export function fill(template: string, values: Record<string, string>): string {
  const out = template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in values)) throw new Error(`Prompt placeholder {{${key}}} has no value.`)
    return values[key]!
  })
  return out.replace(/\n{3,}/g, '\n\n').trim()
}

const block = (file: PromptFile, name: string) => {
  const text = file[name]
  if (text == null) throw new Error(`Prompt block "## ${name}" is missing.`)
  return text
}

/** Opening words for the strengths sentence (Scoring and Feedback Format). */
export const STRENGTH_STEMS: Record<string, string> = {
  team: 'You are creating an inclusive research team and research environment by',
  design: 'You are designing more inclusive research by',
  data: 'You are incorporating EDIA principles into your research analysis by',
  dissemination: 'You are bringing EDIA principles into the process of research dissemination by',
  grants: 'You are already incorporating EDIA principles in your grant writing and reporting by',
}

const ANSWER_LABELS = Object.fromEntries(SCALES.withNA.map((o) => [o.value, o.label]))

/**
 * One practice as sent to Cohere: the question's short label, the practice text and the
 * answer chosen. Nothing that identifies the participant.
 */
export const itemLine = (item: Pick<ItemScore, 'label' | 'text' | 'value'>) =>
  `- ${item.label}: ${item.text.replace(/\s+/g, ' ').trim()} (answer: ${ANSWER_LABELS[item.value] ?? item.value})`

const lines = (items: Pick<ItemScore, 'label' | 'text' | 'value'>[], none: string) =>
  items.length ? items.map(itemLine).join('\n') : none

export type AreaPromptInput = {
  sectionKey: string
  areaName: string
  band: Band
  strengthItems: ItemScore[]
  growthItems: ItemScore[]
  growthMode: 'improve' | 'stretch'
  withGoals: boolean
}

export function buildAreaPrompt(input: AreaPromptInput, file = loadPrompt('area')) {
  const strengthsMode = input.strengthItems.length ? 'strengths' : 'encourage'
  const user = fill(block(file, 'user'), {
    areaName: input.areaName,
    band: bandLabel(input.band),
    strengthItems: lines(input.strengthItems, '- (none rated "I do this sometimes" or higher yet)'),
    growthItems: lines(input.growthItems, '- (none)'),
    strengthsInstructions: fill(block(file, strengthsMode), {
      strengthStem: STRENGTH_STEMS[input.sectionKey] ?? 'You are building inclusive research practice by',
    }),
    growthInstructions: fill(block(file, input.growthMode), {}),
    goalInstructions: fill(block(file, input.withGoals ? 'goals' : 'noGoals'), {}),
  })
  return { system: fill(block(file, 'system'), {}), user, strengthsMode } as const
}

export type PriorityPromptInput = {
  areaName: string
  band: Band | null
  focusItems: Pick<ItemScore, 'label' | 'text' | 'value'>[]
  /** Questions in the area, used when it wasn't assessed (no rated practices). */
  areaQuestions: string[]
  givenGoals: string[]
}

export function buildPriorityPrompt(input: PriorityPromptInput, file = loadPrompt('priority')) {
  const focus = input.focusItems.length
    ? input.focusItems.map(itemLine).join('\n')
    : input.areaQuestions.map((q) => `- ${q}`).join('\n') || '- (general practice in this area)'
  const user = fill(block(file, 'user'), {
    areaName: input.areaName,
    levelLine: input.band
      ? `The researcher's level in this area: ${bandLabel(input.band)}`
      : 'This area was not assessed for this researcher (the questions did not apply, or every answer was Unsure or Not applicable), so suggest general starting points.',
    focusItems: focus,
    givenGoals: input.givenGoals.length ? input.givenGoals.map((g) => `- ${g}`).join('\n') : '- (none)',
  })
  return { system: fill(block(file, 'system'), {}), user }
}

export const RETRY_MESSAGE = (problems: string[]) =>
  `Your reply had these problems:\n${problems.map((p) => `- ${p}`).join('\n')}\n\nReply again with a corrected JSON object that matches the schema. Cite only the passage ids supplied.`
