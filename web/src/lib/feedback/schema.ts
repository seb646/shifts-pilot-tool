/**
 * JSON Schemas for the generation calls (Cohere structured outputs). Citations are inline
 * markers in the text ("…heterogeneity [P2].", see validate.ts), so the schema holds only
 * text. Cohere doesn't support minItems/maxItems, so counts are checked in validate.ts.
 */

const text = () => ({ type: 'object', properties: { text: { type: 'string' } }, required: ['text'] })

/** A goal: the action, then why (what the cited literature says and how it applies). */
const goal = () => ({
  type: 'object',
  properties: { text: { type: 'string' }, rationale: { type: 'string' } },
  required: ['text', 'rationale'],
})

/** Summaries always; goals only when there are passages to ground them in. */
export function areaSchema(passageIds: string[]): Record<string, unknown> {
  const withGoals = passageIds.length > 0
  return {
    type: 'object',
    properties: {
      strengthsSummary: text(),
      growthSummary: text(),
      ...(withGoals ? { shortTermGoal: goal(), longerTermGoal: goal() } : {}),
    },
    required: ['strengthsSummary', 'growthSummary', ...(withGoals ? ['shortTermGoal', 'longerTermGoal'] : [])],
  }
}

export function prioritySchema(_passageIds: string[]): Record<string, unknown> {
  return {
    type: 'object',
    properties: { strategies: { type: 'array', items: text() } },
    required: ['strategies'],
  }
}
