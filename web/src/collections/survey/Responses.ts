import type { CollectionBeforeChangeHook, CollectionConfig, PayloadHandler } from 'payload'

import { isAdmin, nobody, staffOrOwnResponse, userIsAdmin } from '@/access'
import { auditHooks } from '@/hooks/audit'
import { exportHandler } from '@/lib/admin/exports'
import { participantIdFor } from '@/lib/participants'
import { resetResponse } from '@/lib/survey/responses'

const audit = auditHooks('responses')

const resetHandler: PayloadHandler = async (req) => {
  if (!userIsAdmin(req.user as never))
    return Response.json({ message: 'Only admins can reset responses.' }, { status: 403 })
  const id = Number(req.routeParams?.id)
  const done = await resetResponse(req.payload, id, req)
  return done
    ? Response.json({ ok: true })
    : Response.json({ ok: false, message: 'Response not found.' }, { status: 404 })
}

/** New responses get the participant ID and the account's cohort, so exports never need usernames. */
const stampParticipant: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== 'create' || data.user == null) return data
  const userId = typeof data.user === 'object' ? data.user.id : data.user
  data.participantId ??= participantIdFor(userId)
  if (data.cohort === undefined) {
    const user = await req.payload
      .findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true, req })
      .catch(() => null)
    data.cohort = user?.cohort ?? null
  }
  return data
}

/** One per participant while retakes are off. Written by participant server actions. */
export const Responses: CollectionConfig = {
  slug: 'responses',
  labels: { singular: 'Response', plural: 'Responses' },
  admin: {
    group: 'Pilot',
    useAsTitle: 'participantId',
    defaultColumns: ['participantId', 'cohort', 'institution', 'status', 'submittedAt', 'surveyVersion'],
    description:
      'Open a response to see its answers, scores and report. Exports use participant IDs, never usernames, and each one is recorded in the audit log.',
    components: {
      beforeListTable: ['/components/admin/ResponseExports#ResponseExports'],
      views: {
        edit: {
          // The read-only response viewer replaces the field form (responses are never edited).
          default: { Component: '/components/admin/ResponseViewer#ResponseViewer' },
        },
      },
    },
  },
  defaultSort: '-startedAt',
  access: {
    read: staffOrOwnResponse,
    create: nobody,
    update: nobody,
    delete: isAdmin,
  },
  hooks: {
    beforeChange: [stampParticipant],
    afterChange: audit.afterChange,
    // Answers are removed by the database (ON DELETE CASCADE).
    afterDelete: audit.afterDelete,
  },
  endpoints: [
    { path: '/:id/reset', method: 'post', handler: resetHandler },
    // Registered before /:id routes would match "export" as an id.
    { path: '/export', method: 'get', handler: exportHandler },
  ],
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      unique: true,
      index: true,
      admin: { description: 'Empty once the participant withdrew and the response was anonymized.' },
    },
    {
      name: 'participantId',
      label: 'Participant ID',
      type: 'text',
      unique: true,
      index: true,
      admin: { readOnly: true, description: 'P-0030 for a linked account; A-… once anonymized.' },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'cohort',
          type: 'text',
          index: true,
          admin: {
            readOnly: true,
            width: '50%',
            description: 'From the signup code.',
            components: { Cell: '/components/admin/Cells#PlainCell' },
          },
        },
        {
          name: 'institution',
          type: 'select',
          index: true,
          options: [
            { label: 'University of Toronto', value: 'uoft' },
            { label: 'York University', value: 'york' },
            { label: 'Other', value: 'other' },
          ],
          admin: {
            readOnly: true,
            width: '50%',
            description: 'From I.1, set on submit.',
            components: { Cell: '/components/admin/Cells#InstitutionCell' },
          },
        },
      ],
    },
    {
      name: 'surveyVersion',
      type: 'relationship',
      relationTo: 'survey-versions',
      required: true,
      index: true,
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'in_progress',
      index: true,
      options: [
        { label: 'In progress', value: 'in_progress' },
        { label: 'Submitted', value: 'submitted' },
      ],
      admin: { position: 'sidebar', components: { Cell: '/components/admin/StatusPill#StatusCell' } },
    },
    {
      name: 'startedAt',
      type: 'date',
      required: true,
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'submittedAt',
      label: 'Submitted',
      type: 'date',
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'lastSectionKey',
      type: 'text',
      admin: { position: 'sidebar', description: 'Where the participant was, so they can resume.' },
    },
    {
      name: 'anonymizedAt',
      type: 'date',
      admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
  ],
}
