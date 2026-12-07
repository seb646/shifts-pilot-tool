import type { GlobalAfterChangeHook, GlobalConfig } from 'payload'

import { isAdmin, isAdminOrResearcher } from '@/access'
import { changedFields, writeAudit } from '@/hooks/audit'

export const INSTITUTION_OPTIONS = [
  { label: 'University of Toronto', value: 'uoft' },
  { label: 'York University', value: 'york' },
]

const AREA_OPTIONS = [
  { label: 'Team and Environment', value: 'team' },
  { label: 'Design and Methodology', value: 'design' },
  { label: 'Data and Analysis', value: 'data' },
  { label: 'Dissemination', value: 'dissemination' },
  { label: 'Grant Writing and Reporting', value: 'grants' },
]

/** Records which top-level fields changed (earlier content is kept in the global's version history). */
const globalAudit: GlobalAfterChangeHook = async ({ doc, previousDoc, req }) => {
  const fields = changedFields(doc, previousDoc)
  if (fields.length)
    await writeAudit(req, {
      action: 'results-content.update',
      targetCollection: 'results-content',
      targetId: 'global',
      details: { fields },
    })
  return doc
}

/**
 * Static, admin-editable parts of the results page: institution resources (chosen by the
 * participant's answer to I.1) and the Share Your Successes section with the TIDE call to action.
 * Loaded from content/results-content.yaml by `pnpm seed:results`.
 */
export const ResultsContent: GlobalConfig = {
  slug: 'results-content',
  label: 'Results page content',
  admin: {
    group: 'Survey content',
    description:
      'Shown on every participant’s results page. Changes appear immediately, including for participants who have already submitted.',
  },
  access: { read: isAdminOrResearcher, update: isAdmin },
  versions: { max: 25 },
  hooks: { afterChange: [globalAudit] },
  fields: [
    {
      name: 'resources',
      type: 'array',
      labels: { singular: 'Resource block', plural: 'Resource blocks' },
      admin: {
        description:
          'Resources listed under a research area, for participants from one institution (from I.1). A link with no URL shows as plain text.',
        initCollapsed: true,
        components: { RowLabel: '/components/admin/ResourceRowLabel#ResourceRowLabel' },
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'institution',
              type: 'select',
              required: true,
              options: INSTITUTION_OPTIONS,
              admin: { width: '50%' },
            },
            {
              name: 'sectionKey',
              label: 'Research area',
              type: 'select',
              required: true,
              options: AREA_OPTIONS,
              admin: { width: '50%' },
            },
          ],
        },
        {
          name: 'intro',
          type: 'textarea',
          admin: { description: 'Optional sentence before the links.' },
        },
        {
          name: 'links',
          type: 'array',
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'label', type: 'text', required: true, admin: { width: '40%' } },
                {
                  name: 'url',
                  type: 'text',
                  admin: { width: '60%', placeholder: 'https://…' },
                  validate: (value: unknown) =>
                    !value || /^https?:\/\/\S+$/.test(String(value))
                      ? true
                      : 'Use a full web address starting with https://',
                },
              ],
            },
          ],
        },
      ],
    },
    {
      name: 'shareSuccesses',
      label: 'Share Your Successes',
      type: 'group',
      admin: {
        description:
          'Shown when any area is above 60%. {areas} is replaced with the participant’s highest such area(s).',
      },
      fields: [
        { name: 'heading', type: 'text', required: true, defaultValue: 'Share your successes' },
        { name: 'body', type: 'textarea', required: true },
        { name: 'tideText', label: 'TIDE paragraph', type: 'textarea' },
        {
          type: 'row',
          fields: [
            { name: 'ctaLabel', label: 'Button text', type: 'text', admin: { width: '40%' } },
            { name: 'ctaUrl', label: 'Button link', type: 'text', admin: { width: '60%' } },
          ],
        },
      ],
    },
  ],
}

export { AREA_OPTIONS }
