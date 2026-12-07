import type { CollectionConfig } from 'payload'

import { isAdminOrResearcher, nobody } from '@/access'
import { BANDS } from '@/lib/scoring'

const SECTION_OPTIONS = [
  { label: 'Team and Environment', value: 'team' },
  { label: 'Design and Methodology', value: 'design' },
  { label: 'Data and Analysis', value: 'data' },
  { label: 'Dissemination', value: 'dissemination' },
  { label: 'Grant Writing and Reporting', value: 'grants' },
]

/**
 * Section scores for one submitted response, written when it's submitted and replaced when
 * scores are recomputed. Staff only: participants never receive percentages, through the
 * API or the results page.
 */
export const Scores: CollectionConfig = {
  slug: 'scores',
  labels: { singular: 'Score', plural: 'Scores' },
  admin: {
    group: 'Survey data',
    useAsTitle: 'summary',
    defaultColumns: ['response', 'summary', 'scaleMode', 'computedAt'],
    description:
      'Raw section percentages for each submitted response (participants see bands only). Written on submit; recompute from Scoring settings after changing them.',
  },
  defaultSort: '-computedAt',
  access: {
    read: isAdminOrResearcher,
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  fields: [
    {
      name: 'response',
      type: 'relationship',
      relationTo: 'responses',
      required: true,
      unique: true,
      index: true,
      admin: { readOnly: true },
    },
    {
      name: 'summary',
      type: 'text',
      admin: { readOnly: true, description: 'Each section’s percent and band.' },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'scaleMode',
          type: 'select',
          required: true,
          options: [
            { label: 'Spec (1 = 20%)', value: 'spec' },
            { label: 'Rescaled (1 = 0%)', value: 'rescaled' },
          ],
          admin: { readOnly: true, width: '33%' },
        },
        {
          name: 'matrixScoring',
          type: 'select',
          required: true,
          options: [
            { label: 'Mean of rows', value: 'mean' },
            { label: 'Each row', value: 'perRow' },
          ],
          admin: { readOnly: true, width: '33%' },
        },
        {
          name: 'computedAt',
          type: 'date',
          required: true,
          admin: { readOnly: true, width: '33%', date: { pickerAppearance: 'dayAndTime' } },
        },
      ],
    },
    {
      name: 'consistent',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        readOnly: true,
        description: 'Two or more assessed sections, all in the same band.',
      },
    },
    {
      name: 'sections',
      type: 'array',
      admin: { readOnly: true },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'sectionKey',
              type: 'select',
              required: true,
              options: SECTION_OPTIONS,
              admin: { width: '30%' },
            },
            { name: 'percent', type: 'number', admin: { width: '15%' } },
            {
              name: 'band',
              type: 'select',
              options: BANDS.map((b) => ({ label: b.label, value: b.key })),
              admin: { width: '20%' },
            },
            { name: 'scorableCount', type: 'number', required: true, admin: { width: '15%' } },
            { name: 'assessed', type: 'checkbox', admin: { width: '20%' } },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'strongest', type: 'checkbox', admin: { width: '33%' } },
            { name: 'growth', type: 'checkbox', admin: { width: '33%' } },
            {
              name: 'shareSuccesses',
              type: 'checkbox',
              label: 'Share successes',
              admin: { width: '33%' },
            },
          ],
        },
        {
          name: 'detail',
          type: 'json',
          admin: {
            description:
              'Item scores and the strength and growth items chosen for feedback (used by AI feedback in Phase 5).',
          },
        },
      ],
    },
  ],
}
