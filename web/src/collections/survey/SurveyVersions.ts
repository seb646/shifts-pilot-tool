import { APIError, type CollectionConfig, type PayloadHandler } from 'payload'

import { isAdmin, staffOrPublishedVersion, userIsAdmin } from '@/access'
import { auditHooks } from '@/hooks/audit'
import { duplicateVersion, publishVersion, SurveyVersionError } from '@/lib/survey/versions'
import { asSystem, isSystem, LOCKED_MESSAGE } from './locking'

const adminEndpoint =
  (
    action: (
      payload: Parameters<PayloadHandler>[0]['payload'],
      id: number,
      req: Parameters<PayloadHandler>[0],
    ) => Promise<{ id: number }>,
  ): PayloadHandler =>
  async (req) => {
    if (!userIsAdmin(req.user as never))
      return Response.json({ message: 'Only admins can do this.' }, { status: 403 })
    const id = Number(req.routeParams?.id)
    try {
      const result = await action(req.payload, id, req)
      return Response.json({ ok: true, id: result.id })
    } catch (err) {
      if (err instanceof SurveyVersionError)
        return Response.json(
          { ok: false, message: err.message, problems: err.problems },
          { status: 400 },
        )
      throw err
    }
  }

/**
 * A complete, immutable-once-published copy of the survey. Responses point at the version the
 * participant saw, so editing questions mid-pilot never changes existing data.
 */
export const SurveyVersions: CollectionConfig = {
  slug: 'survey-versions',
  labels: { singular: 'Survey version', plural: 'Survey versions' },
  admin: {
    group: 'Survey',
    useAsTitle: 'versionLabel',
    defaultColumns: ['versionLabel', 'status', 'publishedAt', 'updatedAt'],
    description:
      'Only one version is published at a time. Published and archived versions are locked: duplicate one as a draft to edit it, then publish the draft.',
    components: {
      edit: { beforeDocumentControls: ['/components/admin/VersionActions#VersionActions'] },
    },
  },
  defaultSort: '-createdAt',
  access: {
    read: staffOrPublishedVersion,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: {
    beforeChange: [
      ({ data, originalDoc, operation, req }) => {
        if (isSystem(req)) return data
        if (operation === 'create') return { ...data, status: 'draft', publishedAt: null }
        if (originalDoc && originalDoc.status !== 'draft')
          throw new APIError(LOCKED_MESSAGE, 403, undefined, true)
        return data
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        if (isSystem(req)) return
        const version = await req.payload.findByID({
          collection: 'survey-versions',
          id,
          depth: 0,
          overrideAccess: true,
          req,
        })
        if (version.status !== 'draft')
          throw new APIError('Only draft versions can be deleted.', 403, undefined, true)
        const responses = await req.payload.count({
          collection: 'responses',
          where: { surveyVersion: { equals: id } },
          overrideAccess: true,
          req,
        })
        if (responses.totalDocs > 0)
          throw new APIError(
            'This version has responses, so it can’t be deleted.',
            403,
            undefined,
            true,
          )
        // Remove the draft's own sections and questions with it.
        await asSystem(req, async () => {
          await req.payload.delete({
            collection: 'survey-questions',
            where: { surveyVersion: { equals: id } },
            overrideAccess: true,
            req,
          })
          await req.payload.delete({
            collection: 'survey-sections',
            where: { surveyVersion: { equals: id } },
            overrideAccess: true,
            req,
          })
        })
      },
    ],
    ...auditHooks('survey-versions'),
  },
  endpoints: [
    {
      path: '/:id/publish',
      method: 'post',
      handler: adminEndpoint((payload, id, req) => publishVersion(payload, id, req.user as never)),
    },
    {
      path: '/:id/duplicate',
      method: 'post',
      handler: adminEndpoint((payload, id, req) =>
        duplicateVersion(payload, id, req.user as never),
      ),
    },
  ],
  fields: [
    {
      name: 'versionLabel',
      type: 'text',
      required: true,
      unique: true,
      admin: { description: 'e.g. “Draft 3 (2026-11-02)” or “Pilot v1.1”.' },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      index: true,
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Published', value: 'published' },
        { label: 'Archived', value: 'archived' },
      ],
      admin: {
        components: { Cell: '/components/admin/StatusPill#StatusCell' },
        position: 'sidebar',
        readOnly: true,
        description: 'Change with the Publish button. Publishing archives the previous version.',
      },
    },
    {
      name: 'publishedAt',
      type: 'date',
      admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'preamble',
      type: 'textarea',
      admin: {
        description:
          'Shown before the survey starts. Blank lines separate paragraphs; [text](url) makes a link; *text* is emphasis.',
      },
    },
    {
      name: 'dataNotice',
      type: 'textarea',
      admin: { description: 'The “Data and Privacy” notice shown with the preamble.' },
    },
    {
      name: 'notes',
      type: 'textarea',
      admin: {
        description: 'Internal notes on what changed in this version. Not shown to participants.',
      },
    },
  ],
}
