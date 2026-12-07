import type { CollectionConfig } from 'payload'

import { isAdmin, staffOrPublishedContent } from '@/access'
import { displayConditionField, orderField, versionField } from './fields'
import { lockToDraftOnChange, lockToDraftOnDelete } from './locking'

export const SCORED_SECTION_KEYS = ['team', 'design', 'data', 'dissemination', 'grants'] as const

export const SurveySections: CollectionConfig = {
  slug: 'survey-sections',
  labels: { singular: 'Section', plural: 'Sections' },
  admin: {
    group: 'Survey content',
    useAsTitle: 'title',
    defaultColumns: ['numeral', 'title', 'key', 'scored', 'surveyVersion', 'order'],
    description: 'One page of the survey each. Filter by version to see one survey at a time.',
  },
  defaultSort: 'order',
  access: {
    read: staffOrPublishedContent,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: {
    beforeChange: [lockToDraftOnChange],
    beforeDelete: [lockToDraftOnDelete],
  },
  fields: [
    versionField('The survey version this section belongs to.'),
    orderField,
    {
      type: 'row',
      fields: [
        { name: 'numeral', type: 'text', admin: { width: '15%', description: 'e.g. II' } },
        { name: 'title', type: 'text', required: true, admin: { width: '55%' } },
        {
          name: 'key',
          type: 'text',
          required: true,
          admin: {
            width: '30%',
            description: `Stable ID used in the URL and scoring. Scored keys: ${SCORED_SECTION_KEYS.join(', ')}.`,
          },
        },
      ],
    },
    {
      name: 'scored',
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar', description: 'Counts towards the results bands (Phase 3).' },
    },
    {
      name: 'description',
      type: 'textarea',
      admin: {
        description: 'Optional intro shown under the section title. [text](url) makes a link.',
      },
    },
    displayConditionField(
      'Optional. Hides the whole section, e.g. section IV: {"any":[{"question":"I.3","in":["yes","unsure"]}, …]}.',
    ),
    {
      name: 'subsections',
      type: 'array',
      labels: { singular: 'Subsection', plural: 'Subsections' },
      admin: {
        description:
          'Optional headed groups within the section, each with its own condition (e.g. the discipline groups in III).',
        initCollapsed: true,
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'key', type: 'text', required: true, admin: { width: '30%' } },
            { name: 'title', type: 'text', required: true, admin: { width: '70%' } },
          ],
        },
        { name: 'description', type: 'textarea' },
        displayConditionField(),
      ],
    },
  ],
}
