import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionConfig,
  type PayloadHandler,
} from 'payload'

import { isAdmin, isAdminOrResearcher, userIsAdmin } from '@/access'
import { auditHooks, writeAudit } from '@/hooks/audit'
import { importHandler } from '@/lib/library/importEndpoint'
import { queueIngest } from '@/lib/library/queue'
import { AREA_KEYS } from '@/lib/library/rows'
import { SECTION_NAMES } from '@/lib/scoring'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const audit = auditHooks('documents')

export const AREA_OPTIONS = AREA_KEYS.map((value) => ({ label: SECTION_NAMES[value]!, value }))

export const STATUS_OPTIONS = [
  { label: 'Pending', value: 'pending' },
  { label: 'Parsed', value: 'parsed' },
  { label: 'Embedded', value: 'embedded' },
  { label: 'Failed', value: 'failed' },
] as const

/**
 * Hashes a newly uploaded file and refuses it if the same file is already in the library.
 * Any new file or URL puts the document back to "pending" so it's processed again.
 */
const beforeChange: CollectionBeforeChangeHook = async ({ data, req, originalDoc, operation }) => {
  const file = req.file
  if (file?.data) {
    const hash = crypto.createHash('sha256').update(file.data).digest('hex')
    const twin = await req.payload.find({
      collection: 'documents',
      where: {
        contentHash: { equals: hash },
        ...(originalDoc?.id ? { id: { not_equals: originalDoc.id } } : {}),
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const existing = twin.docs[0]
    if (existing) {
      throw new APIError(
        `This file is already in the library as “${existing.title}” (document ${existing.id}).`,
        409,
        { duplicateOf: existing.id },
        true,
      )
    }
    data.contentHash = hash
  }
  if (req.context?.ingesting) return data

  const urlChanged = operation === 'update' && data.sourceUrl !== undefined && data.sourceUrl !== originalDoc?.sourceUrl
  const hasFile = Boolean(file?.data || data.filename || originalDoc?.filename)
  const type = data.type ?? originalDoc?.type
  if (operation === 'create' || file?.data || (urlChanged && type === 'web' && !hasFile)) {
    if (type === 'pdf' && !hasFile) {
      data.status = 'failed'
      data.error = 'No PDF attached. Upload the file to this document, then click Retry.'
    } else if (type === 'web' && !hasFile && !(data.sourceUrl ?? originalDoc?.sourceUrl)) {
      data.status = 'failed'
      data.error = 'A web page needs a URL or a saved PDF of the page.'
    } else {
      data.status = 'pending'
      data.error = null
    }
  }
  return data
}

const afterChange: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
  if (req.context?.ingesting || req.context?.skipQueue) return doc
  const becamePending =
    doc.status === 'pending' && (operation === 'create' || previousDoc?.status !== 'pending' || req.file)
  if (becamePending) await queueIngest(req.payload, doc.id, { req })
  return doc
}

const adminOnly = (handler: PayloadHandler): PayloadHandler => async (req) => {
  if (!userIsAdmin(req.user as never))
    return Response.json({ ok: false, message: 'Only admins can do this.' }, { status: 403 })
  return handler(req)
}

/** Retry: process the document again (extract, chunk, embed). Re-fetch: also re-download a web page. */
const reprocess = (refetch: boolean): PayloadHandler =>
  adminOnly(async (req) => {
    const id = Number(req.routeParams?.id)
    const doc = await req.payload
      .findByID({ collection: 'documents', id, depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!doc) return Response.json({ ok: false, message: 'Document not found.' }, { status: 404 })
    if (refetch && (doc.type !== 'web' || !doc.sourceUrl || doc.filename))
      return Response.json(
        { ok: false, message: 'Only web pages added by URL (no saved PDF) can be re-fetched.' },
        { status: 400 },
      )
    if (doc.type === 'pdf' && !doc.filename)
      return Response.json(
        { ok: false, message: 'Upload the PDF to this document first, then retry.' },
        { status: 400 },
      )
    await req.payload.update({
      collection: 'documents',
      id,
      data: { status: 'pending', error: null },
      overrideAccess: true,
      context: { skipQueue: true, skipAudit: true },
    })
    await queueIngest(req.payload, id)
    await writeAudit(req, {
      action: refetch ? 'documents.refetch' : 'documents.retry',
      targetCollection: 'documents',
      targetId: String(id),
    })
    return Response.json({ ok: true })
  })

/**
 * Retry every failed document at once ("Retry all" on the Documents list). PDFs with no file
 * attached are skipped, as Retry on one document refuses them.
 */
const retryFailed: PayloadHandler = adminOnly(async (req) => {
  const failed = await req.payload.find({
    collection: 'documents',
    where: { status: { equals: 'failed' } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { type: true, filename: true },
  })
  const ids = failed.docs.filter((d) => !(d.type === 'pdf' && !d.filename)).map((d) => d.id)
  for (const id of ids) {
    await req.payload.update({
      collection: 'documents',
      id,
      data: { status: 'pending', error: null },
      overrideAccess: true,
      context: { skipQueue: true, skipAudit: true },
    })
    await queueIngest(req.payload, id)
  }
  if (ids.length)
    await writeAudit(req, {
      action: 'documents.retry-failed',
      targetCollection: 'documents',
      targetId: 'failed',
      details: { ids },
    })
  return Response.json({ ok: true, queued: ids.length, skipped: failed.docs.length - ids.length })
})

/** One literature-library document: a PDF, or a web page (fetched by URL or saved as PDF). */
export const Documents: CollectionConfig = {
  slug: 'documents',
  labels: { singular: 'Document', plural: 'Documents' },
  admin: {
    group: 'Library',
    useAsTitle: 'title',
    defaultColumns: ['title', 'status', 'type', 'areas', 'year', 'chunkCount', 'updatedAt'],
    listSearchableFields: ['title', 'authors', 'sourceId', 'filename'],
    description:
      'Each document is extracted, split into chunks and embedded for AI feedback. Filter by Status to find failures; Retry processes a document again. Deleting a document deletes its chunks.',
    components: {
      beforeListTable: ['/components/admin/LibraryListHeader#LibraryListHeader'],
      edit: { beforeDocumentControls: ['/components/admin/DocumentActions#DocumentActions'] },
      // The description plus the "Import spreadsheet" button, which sits in the page head.
      Description: '/components/admin/LibraryListHeader#LibraryDescription',
    },
  },
  defaultSort: 'title',
  access: {
    read: isAdminOrResearcher,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  upload: {
    mimeTypes: ['application/pdf'],
    filesRequiredOnCreate: false,
    // Used only when S3 storage isn't configured (local development).
    staticDir: process.env.LIBRARY_FILES_DIR || path.resolve(dirname, '../../../library-files'),
    displayPreview: false,
  },
  hooks: {
    beforeChange: [beforeChange],
    afterChange: [afterChange, ...audit.afterChange],
    afterDelete: audit.afterDelete, // chunks go with it (ON DELETE CASCADE)
  },
  endpoints: [
    { path: '/import', method: 'post', handler: adminOnly(importHandler) },
    { path: '/retry-failed', method: 'post', handler: retryFailed },
    { path: '/:id/retry', method: 'post', handler: reprocess(false) },
    { path: '/:id/refetch', method: 'post', handler: reprocess(true) },
  ],
  fields: [
    { name: 'title', type: 'text', required: true },
    {
      type: 'row',
      fields: [
        {
          name: 'type',
          type: 'select',
          required: true,
          defaultValue: 'pdf',
          options: [
            { label: 'PDF', value: 'pdf' },
            { label: 'Web page', value: 'web' },
          ],
          admin: {
            width: '25%',
            description: 'A web page is fetched from its URL unless a saved PDF of it is attached.',
          },
        },
        {
          // Not `url`: upload collections already use that for the file's own link.
          name: 'sourceUrl',
          type: 'text',
          label: 'URL',
          admin: { width: '75%', description: 'Link shown in the reference list.' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'authors', type: 'text', admin: { width: '50%' } },
        {
          name: 'year',
          type: 'number',
          admin: { width: '15%', components: { Cell: '/components/admin/Cells#PlainCell' } },
        },
        { name: 'doi', type: 'text', label: 'DOI', admin: { width: '35%' } },
      ],
    },
    { name: 'publication', type: 'text', label: 'Journal or publisher' },
    {
      type: 'row',
      fields: [
        {
          name: 'areas',
          type: 'select',
          hasMany: true,
          options: AREA_OPTIONS,
          admin: {
            width: '50%',
            description: 'Searched first for feedback in these areas. Leave empty for whole-library only.',
          },
        },
        {
          name: 'institution',
          type: 'select',
          options: [
            { label: 'University of Toronto', value: 'uoft' },
            { label: 'York University', value: 'york' },
          ],
          admin: {
            width: '25%',
            description: 'Institution policy: only shown to that institution’s participants.',
          },
        },
        {
          name: 'licence',
          type: 'select',
          options: [
            { label: 'Open access', value: 'open_access' },
            { label: 'TDM licence', value: 'tdm' },
            { label: 'CC BY', value: 'cc_by' },
          ],
          admin: { width: '25%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'excluded',
          type: 'checkbox',
          defaultValue: false,
          index: true,
          label: 'Excluded from feedback',
          admin: { width: '33%', description: 'Kept in the library but never retrieved or cited.' },
        },
        { name: 'exclusionReason', type: 'text', admin: { width: '67%' } },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: [...STATUS_OPTIONS],
      admin: { position: 'sidebar', readOnly: true, components: { Cell: '/components/admin/StatusPill#StatusCell' } },
    },
    {
      name: 'error',
      type: 'textarea',
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => data?.status === 'failed',
        description: 'Why processing failed. Fix the cause, then click Retry.',
      },
    },
    {
      // Set while a worker processes the document, so two workers never take the same one.
      name: 'processingStartedAt',
      type: 'date',
      admin: { hidden: true },
    },
    {
      name: 'sourceId',
      type: 'text',
      unique: true,
      index: true,
      label: 'Source ID',
      admin: {
        position: 'sidebar',
        description: 'From the spreadsheet (DOI, URL or title). Re-imports update this document.',
      },
    },
    {
      type: 'collapsible',
      label: 'Processing details',
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'pageCount', type: 'number', admin: { readOnly: true, width: '25%' } },
            {
              name: 'chunkCount',
              label: 'Passages',
              type: 'number',
              admin: {
                readOnly: true,
                width: '25%',
                components: { Cell: '/components/admin/Cells#PlainCell' },
              },
            },
            { name: 'embeddingModel', type: 'text', admin: { readOnly: true, width: '50%' } },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'processedAt',
              type: 'date',
              admin: { readOnly: true, width: '50%', date: { pickerAppearance: 'dayAndTime' } },
            },
            {
              name: 'fetchedAt',
              type: 'date',
              admin: {
                readOnly: true,
                width: '50%',
                date: { pickerAppearance: 'dayAndTime' },
                description: 'When the web page was last downloaded.',
              },
            },
          ],
        },
        { name: 'extractedTitle', type: 'text', admin: { readOnly: true } },
        {
          name: 'contentHash',
          type: 'text',
          index: true,
          admin: { readOnly: true, description: 'SHA-256 of the uploaded file.' },
        },
        {
          name: 'textHash',
          type: 'text',
          index: true,
          admin: { readOnly: true, description: 'SHA-256 of the extracted text.' },
        },
        { name: 'extractionStats', type: 'json', admin: { readOnly: true } },
        { name: 'itemType', type: 'text', admin: { readOnly: true } },
        { name: 'origin', type: 'text', label: 'Imported from', admin: { readOnly: true } },
        { name: 'importNotes', type: 'textarea', admin: { readOnly: true } },
      ],
    },
  ],
}
