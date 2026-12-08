import type { CollectionConfig } from 'payload'

import { nobody, staffOrOwnAnswers } from '@/access'

/**
 * One row per question (or matrix row) per response. Written only by the participant
 * autosave and submit actions; (response, answerKey) is unique in the database.
 */
export const Answers: CollectionConfig = {
  slug: 'answers',
  labels: { singular: 'Answer', plural: 'Answers' },
  admin: {
    group: 'Data tables',
    useAsTitle: 'answerKey',
    defaultColumns: ['response', 'answerKey', 'value', 'updatedAt'],
    description: 'Read-only. Matrix rows are stored individually, e.g. II.3.b.',
  },
  access: {
    read: staffOrOwnAnswers,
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
      index: true,
    },
    {
      name: 'question',
      type: 'relationship',
      relationTo: 'survey-questions',
      required: true,
      index: true,
    },
    {
      name: 'answerKey',
      type: 'text',
      required: true,
      admin: { description: 'Question key, plus the row key for matrices (II.3.b).' },
    },
    { name: 'questionKey', type: 'text', required: true },
    { name: 'itemKey', type: 'text' },
    {
      name: 'value',
      type: 'json',
      required: true,
      admin: { description: 'A scale or option value, or a list of values for multiple choice.' },
    },
  ],
}
