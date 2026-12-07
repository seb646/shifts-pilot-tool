import type { Field } from 'payload'

import { conditionErrors } from '@/lib/survey/conditions'

/** A JSON display condition, checked for shape on save. References are checked on publish. */
export const displayConditionField = (description?: string): Field => ({
  name: 'displayCondition',
  type: 'json',
  admin: {
    description:
      description ??
      'Optional. Shown only when this holds, e.g. {"question":"I.3","in":["yes","unsure"]}, {"question":"I.2","includes":"medicine"}, or {"any":[…]} / {"all":[…]}. Leave empty to always show.',
  },
  validate: (value: unknown) => {
    const errors = conditionErrors(value)
    return errors.length ? errors.join(' ') : true
  },
})

export const citationsField: Field = {
  name: 'citations',
  type: 'array',
  labels: { singular: 'Citation', plural: 'Citations' },
  admin: {
    description:
      'Short labels shown behind a “Sources” toggle, e.g. “Miller 2025”. Add a URL for public links.',
    initCollapsed: true,
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'label', type: 'text', required: true, admin: { width: '40%' } },
        { name: 'url', type: 'text', admin: { width: '60%' } },
      ],
    },
  ],
}

/** Read-only relationship to the version, filled in by hooks. */
export const versionField = (description: string): Field => ({
  name: 'surveyVersion',
  type: 'relationship',
  relationTo: 'survey-versions',
  required: true,
  index: true,
  admin: { position: 'sidebar', description },
})

export const orderField: Field = {
  name: 'order',
  type: 'number',
  required: true,
  defaultValue: 0,
  index: true,
  admin: {
    position: 'sidebar',
    description: 'Lower numbers come first. Leave gaps (10, 20, 30…).',
  },
}
