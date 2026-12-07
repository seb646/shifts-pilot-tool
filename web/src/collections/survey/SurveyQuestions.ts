import { APIError, type CollectionConfig } from 'payload'

import { isAdmin, staffOrPublishedContent } from '@/access'
import { citationsField, displayConditionField, orderField, versionField } from './fields'
import { isSystem, lockToDraftOnChange, lockToDraftOnDelete } from './locking'

type Row = { key?: string | null }

/**
 * Questions belong to a section; `surveyVersion` is copied from the section so access rules and
 * locks can filter by version. Matrix rows live in `items` on the question.
 */
export const SurveyQuestions: CollectionConfig = {
  slug: 'survey-questions',
  labels: { singular: 'Question', plural: 'Questions' },
  admin: {
    group: 'Survey content',
    useAsTitle: 'key',
    defaultColumns: ['key', 'label', 'type', 'section', 'archived', 'order'],
    listSearchableFields: ['key', 'label', 'prompt'],
    description:
      'Questions with answers can be archived but not deleted. Edit questions on a draft version, then publish it.',
  },
  defaultSort: 'order',
  access: {
    read: staffOrPublishedContent,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: {
    beforeChange: [
      // Copy the version from the section, so a question always matches its section.
      async ({ data, req, originalDoc }) => {
        const sectionId = data.section ?? originalDoc?.section
        if (sectionId != null) {
          const section = await req.payload.findByID({
            collection: 'survey-sections',
            id: typeof sectionId === 'object' ? sectionId.id : sectionId,
            depth: 0,
            overrideAccess: true,
            req,
          })
          data.surveyVersion =
            typeof section.surveyVersion === 'object'
              ? section.surveyVersion.id
              : section.surveyVersion
        }
        return data
      },
      lockToDraftOnChange,
      // Matrix rows that already have answers can be archived but not removed.
      async ({ data, originalDoc, req }) => {
        if (isSystem(req) || !originalDoc || !Array.isArray(data.items)) return data
        const kept = new Set((data.items as Row[]).map((i) => i.key))
        const removed = ((originalDoc.items ?? []) as Row[]).filter(
          (i) => i.key && !kept.has(i.key),
        )
        for (const row of removed) {
          const answered = await req.payload.count({
            collection: 'answers',
            where: {
              and: [{ question: { equals: originalDoc.id } }, { itemKey: { equals: row.key } }],
            },
            overrideAccess: true,
            req,
          })
          if (answered.totalDocs > 0)
            throw new APIError(
              `Row “${row.key}” has answers. Tick “Archived” on the row instead of removing it.`,
              403,
              undefined,
              true,
            )
        }
        return data
      },
    ],
    beforeDelete: [
      lockToDraftOnDelete,
      async ({ id, req }) => {
        const answered = await req.payload.count({
          collection: 'answers',
          where: { question: { equals: id } },
          overrideAccess: true,
          req,
        })
        if (answered.totalDocs > 0)
          throw new APIError(
            'This question has answers. Tick “Archived” instead of deleting it.',
            403,
            undefined,
            true,
          )
      },
    ],
  },
  fields: [
    {
      name: 'section',
      type: 'relationship',
      relationTo: 'survey-sections',
      required: true,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      ...versionField('Set automatically from the section.'),
      admin: { position: 'sidebar', readOnly: true },
    } as never,
    orderField,
    {
      name: 'archived',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description: 'Hidden from participants; existing answers are kept.',
      },
    },
    {
      name: 'optional',
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar', description: 'Participants may submit without answering.' },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'key',
          type: 'text',
          required: true,
          index: true,
          admin: { width: '20%', description: 'e.g. II.3' },
        },
        {
          name: 'type',
          type: 'select',
          required: true,
          admin: { width: '25%' },
          options: [
            { label: 'Single choice', value: 'single' },
            { label: 'Multiple choice', value: 'multi' },
            { label: 'Yes / No', value: 'yesno' },
            { label: 'Rating (one)', value: 'likert' },
            { label: 'Matrix (rating per row)', value: 'matrix' },
          ],
        },
        {
          name: 'scale',
          type: 'select',
          admin: {
            width: '25%',
            condition: (_, sibling) => sibling?.type === 'likert' || sibling?.type === 'matrix',
            description: 'withNA includes “Not applicable to my research”.',
          },
          options: [
            { label: 'With N/A', value: 'withNA' },
            { label: 'Without N/A', value: 'noNA' },
          ],
        },
        {
          name: 'subsection',
          type: 'text',
          admin: { width: '30%', description: 'Subsection key, if any' },
        },
      ],
    },
    {
      name: 'label',
      type: 'text',
      admin: { description: 'Short name shown in bold before the prompt, e.g. “Recruitment”.' },
    },
    { name: 'prompt', type: 'textarea', required: true },
    {
      name: 'helpText',
      type: 'textarea',
      admin: { description: 'Optional hint shown under the prompt.' },
    },
    {
      name: 'options',
      type: 'array',
      admin: {
        condition: (_, sibling) => sibling?.type === 'single' || sibling?.type === 'multi',
        description:
          'Answer options. Values are stored and used in display conditions; don’t change them once published.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'value', type: 'text', required: true, admin: { width: '30%' } },
            { name: 'label', type: 'text', required: true, admin: { width: '70%' } },
          ],
        },
      ],
    },
    {
      name: 'items',
      type: 'array',
      labels: { singular: 'Row', plural: 'Rows' },
      admin: {
        condition: (_, sibling) => sibling?.type === 'matrix',
        description: 'Matrix rows, each rated on the scale. Drag to reorder.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'key',
              type: 'text',
              required: true,
              admin: { width: '15%', description: 'e.g. b' },
            },
            { name: 'text', type: 'textarea', required: true, admin: { width: '70%' } },
            { name: 'archived', type: 'checkbox', defaultValue: false, admin: { width: '15%' } },
          ],
        },
        displayConditionField(),
        citationsField,
      ],
    },
    displayConditionField(),
    citationsField,
  ],
}
