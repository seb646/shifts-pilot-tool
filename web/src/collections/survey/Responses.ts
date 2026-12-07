import type { CollectionConfig, PayloadHandler } from 'payload'

import { isAdmin, nobody, staffOrOwnResponse, userIsAdmin } from '@/access'
import { auditHooks } from '@/hooks/audit'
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

/** One per participant while retakes are off. Written by participant server actions. */
export const Responses: CollectionConfig = {
  slug: 'responses',
  labels: { singular: 'Response', plural: 'Responses' },
  admin: {
    group: 'Survey data',
    useAsTitle: 'id',
    defaultColumns: ['id', 'user', 'surveyVersion', 'status', 'startedAt', 'submittedAt'],
    description:
      '“Reset response” deletes the answers so the participant can start again on the current published version.',
    components: {
      edit: { beforeDocumentControls: ['/components/admin/ResponseActions#ResponseActions'] },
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
    afterChange: audit.afterChange,
    // Answers are removed by the database (ON DELETE CASCADE).
    afterDelete: audit.afterDelete,
  },
  endpoints: [{ path: '/:id/reset', method: 'post', handler: resetHandler }],
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      unique: true,
      index: true,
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
      admin: { position: 'sidebar' },
    },
    {
      name: 'startedAt',
      type: 'date',
      required: true,
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'submittedAt',
      type: 'date',
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'lastSectionKey',
      type: 'text',
      admin: { position: 'sidebar', description: 'Where the participant was, so they can resume.' },
    },
  ],
}
