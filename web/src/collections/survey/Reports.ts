import type { CollectionConfig, PayloadHandler } from 'payload'

import { isAdminOrResearcher, nobody, userIsAdmin, userIsStaff } from '@/access'
import { writeAudit } from '@/hooks/audit'
import { withReferenceDetails } from '@/lib/feedback/referenceDetails'
import { renderFeedback } from '@/lib/feedback/render'
import { queueReport } from '@/lib/feedback/store'
import type { CallRecord, ReportContent } from '@/lib/feedback/types'

const regenerateHandler: PayloadHandler = async (req) => {
  if (!userIsAdmin(req.user as never))
    return Response.json({ message: 'Only admins can regenerate reports.' }, { status: 403 })
  const id = Number(req.routeParams?.id)
  const report = await req.payload
    .findByID({ collection: 'reports', id, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!report) return Response.json({ ok: false, message: 'Report not found.' }, { status: 404 })
  const responseId = typeof report.response === 'object' ? report.response.id : report.response
  await queueReport(req.payload, responseId, { force: true })
  await writeAudit(req, {
    action: 'reports.regenerate',
    targetCollection: 'reports',
    targetId: String(id),
    details: { response: responseId },
  })
  return Response.json({ ok: true })
}

/** Rendered report plus everything each call was given, for the admin inspector. */
const inspectHandler: PayloadHandler = async (req) => {
  if (!userIsStaff(req.user as never)) return Response.json({ message: 'Not allowed.' }, { status: 403 })
  const id = Number(req.routeParams?.id)
  const report = await req.payload
    .findByID({ collection: 'reports', id, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!report) return Response.json({ message: 'Report not found.' }, { status: 404 })
  const content = report.content as ReportContent | null
  return Response.json({
    status: report.status,
    error: report.error ?? null,
    view: content ? renderFeedback(await withReferenceDetails(req.payload, content)) : null,
    calls: (report.retrieval as CallRecord[] | null) ?? [],
  })
}

const STATUS_OPTIONS = [
  { label: 'Queued', value: 'queued' },
  { label: 'Generating', value: 'generating' },
  { label: 'Ready', value: 'ready' },
  { label: 'Failed', value: 'failed' },
]

/**
 * AI feedback for one submitted response, generated once by the `generateReport` job and
 * stored. Written only by the system; staff can read it, and admins can regenerate it.
 * Participants never read this collection: the results page renders it on the server.
 */
export const Reports: CollectionConfig = {
  slug: 'reports',
  labels: { singular: 'Report', plural: 'Reports' },
  admin: {
    group: 'Data tables',
    useAsTitle: 'id',
    defaultColumns: ['id', 'response', 'status', 'generationModel', 'promptVersion', 'generatedAt'],
    description:
      'AI feedback for each submitted response, with the passages each part was given. Regenerate replaces a report (for example after changing the prompt or model).',
    components: {
      edit: { beforeDocumentControls: ['/components/admin/ReportActions#ReportActions'] },
    },
  },
  defaultSort: '-queuedAt',
  access: {
    read: isAdminOrResearcher,
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  endpoints: [
    { path: '/:id/regenerate', method: 'post', handler: regenerateHandler },
    { path: '/:id/inspect', method: 'get', handler: inspectHandler },
  ],
  fields: [
    {
      name: 'inspector',
      type: 'ui',
      admin: { components: { Field: '/components/admin/ReportInspector#ReportInspector' } },
    },
    {
      name: 'response',
      type: 'relationship',
      relationTo: 'responses',
      required: true,
      unique: true,
      index: true,
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'queued',
      index: true,
      options: STATUS_OPTIONS,
      admin: {
        readOnly: true,
        position: 'sidebar',
        components: { Cell: '/components/admin/StatusPill#StatusCell' },
      },
    },
    {
      name: 'error',
      type: 'text',
      admin: { readOnly: true, position: 'sidebar', condition: (data) => Boolean(data?.error) },
    },
    { name: 'attempts', type: 'number', defaultValue: 0, admin: { readOnly: true, position: 'sidebar' } },
    {
      name: 'queuedAt',
      type: 'date',
      admin: { readOnly: true, position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'startedAt',
      type: 'date',
      admin: { readOnly: true, position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'generatedAt',
      type: 'date',
      admin: { readOnly: true, position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      type: 'row',
      fields: [
        { name: 'generationModel', type: 'text', admin: { readOnly: true, width: '34%' } },
        { name: 'rerankModel', type: 'text', admin: { readOnly: true, width: '33%' } },
        { name: 'embeddingModel', type: 'text', admin: { readOnly: true, width: '33%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'promptVersion', type: 'text', admin: { readOnly: true, width: '34%' } },
        {
          name: 'inputTokens',
          type: 'number',
          admin: { readOnly: true, width: '33%', description: 'Billed by Cohere, all calls.' },
        },
        { name: 'outputTokens', type: 'number', admin: { readOnly: true, width: '33%' } },
      ],
    },
    // Raw JSON, shown through the inspector above.
    { name: 'content', type: 'json', admin: { hidden: true } },
    { name: 'retrieval', type: 'json', admin: { hidden: true } },
    { name: 'retrievedChunkIds', type: 'json', admin: { hidden: true } },
    { name: 'warnings', type: 'json', admin: { hidden: true } },
  ],
}
