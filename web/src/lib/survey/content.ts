import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'

import type { SurveyTree } from './types'

/**
 * Where survey content lives. In the repo it's the top-level `content/` folder; inside the
 * Compose web container it's mounted at /content (CONTENT_DIR).
 */
export const contentDir = () =>
  process.env.CONTENT_DIR || path.resolve(process.cwd(), '..', 'content')

/** Drops `x-…` keys (YAML anchor holders) at any depth. */
const stripExtensions = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stripExtensions)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !key.startsWith('x-'))
        .map(([key, v]) => [key, stripExtensions(v)]),
    )
  }
  return value
}

/** Parses survey YAML into a SurveyTree. Shape is checked later by `surveyErrors`. */
export function parseSurveyYaml(source: string): SurveyTree {
  const data = stripExtensions(parse(source)) as Partial<SurveyTree>
  if (!data || typeof data !== 'object' || !Array.isArray(data.sections))
    throw new Error('Survey file must have a top-level "sections" list.')
  return {
    versionLabel: String(data.versionLabel ?? '').trim(),
    preamble: data.preamble ?? null,
    dataNotice: data.dataNotice ?? null,
    sections: data.sections.map((s) => ({
      ...s,
      key: String(s.key),
      scored: Boolean(s.scored),
      subsections: s.subsections ?? [],
      questions: (s.questions ?? []).map((q) => ({
        ...q,
        key: String(q.key),
        citations: q.citations ?? [],
        items: (q.items ?? []).map((i) => ({
          ...i,
          key: String(i.key),
          citations: i.citations ?? [],
        })),
      })),
    })),
  }
}

export function readSurveyFile(file = 'survey-draft-3.yaml'): SurveyTree {
  const full = path.isAbsolute(file) ? file : path.join(contentDir(), file)
  return parseSurveyYaml(fs.readFileSync(full, 'utf8'))
}
