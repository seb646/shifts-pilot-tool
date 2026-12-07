import {
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type PayloadRequest,
} from 'payload'

/** Set on req.context by trusted server code (seed loader, publish, duplicate) to bypass locks. */
export const SURVEY_SYSTEM = 'surveySystem'

export const isSystem = (req: PayloadRequest) => Boolean(req.context?.[SURVEY_SYSTEM])

/** Runs `fn` with the lock bypass set on this request's context, then restores it. */
export async function asSystem<T>(req: PayloadRequest, fn: () => Promise<T>): Promise<T> {
  const previous = req.context?.[SURVEY_SYSTEM]
  req.context = { ...req.context, [SURVEY_SYSTEM]: true }
  try {
    return await fn()
  } finally {
    req.context = { ...req.context, [SURVEY_SYSTEM]: previous }
  }
}

export const LOCKED_MESSAGE =
  'This survey version is published or archived, so it can’t be changed. Use “Duplicate as draft” on the version, edit the draft, then publish it.'

const idOf = (value: unknown): number | null => {
  if (value == null) return null
  if (typeof value === 'object' && 'id' in (value as object))
    return Number((value as { id: unknown }).id)
  return Number(value)
}

export async function assertDraftVersion(req: PayloadRequest, versionRef: unknown) {
  const id = idOf(versionRef)
  if (id == null || Number.isNaN(id)) return
  const version = await req.payload.findByID({
    collection: 'survey-versions',
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (version.status !== 'draft') throw new APIError(LOCKED_MESSAGE, 403, undefined, true)
}

/** Sections and questions can only change while their version is a draft. */
export const lockToDraftOnChange: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (isSystem(req)) return data
  if (originalDoc?.surveyVersion != null) await assertDraftVersion(req, originalDoc.surveyVersion)
  if (data.surveyVersion != null && idOf(data.surveyVersion) !== idOf(originalDoc?.surveyVersion))
    await assertDraftVersion(req, data.surveyVersion)
  return data
}

export const lockToDraftOnDelete: CollectionBeforeDeleteHook = async ({ id, req, collection }) => {
  if (isSystem(req)) return
  const doc = await req.payload.findByID({
    collection: collection.slug as 'survey-sections' | 'survey-questions',
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  await assertDraftVersion(req, doc.surveyVersion)
}
