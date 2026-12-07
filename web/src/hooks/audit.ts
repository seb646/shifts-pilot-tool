import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionSlug,
  PayloadRequest,
} from 'payload'

/** Fields that are never written to the audit log, and whose changes alone don't count. */
const IGNORED_FIELDS = new Set([
  'password',
  'hash',
  'salt',
  'sessions',
  'loginAttempts',
  'lockUntil',
  'resetPasswordToken',
  'resetPasswordExpiration',
  'resetPasswordRequestedAt',
  'updatedAt',
  'createdAt',
])

type Doc = Record<string, unknown>

const normalize = (value: unknown): unknown => {
  // Relationships may arrive populated ({ id, ... }) or as bare IDs.
  if (value && typeof value === 'object' && 'id' in (value as Doc)) return (value as Doc).id
  return value
}

export const changedFields = (doc: Doc, previousDoc: Doc | undefined): string[] => {
  const keys = new Set([...Object.keys(doc), ...Object.keys(previousDoc ?? {})])
  return [...keys]
    .filter((key) => !IGNORED_FIELDS.has(key) && key !== 'id')
    .filter(
      (key) =>
        JSON.stringify(normalize(doc[key])) !== JSON.stringify(normalize(previousDoc?.[key])),
    )
    .sort()
}

const actorFor = (req: PayloadRequest) => {
  const user = req.user as { id?: number; username?: string; collection?: string } | null
  if (user?.collection === 'users' && user.id != null) {
    return { actor: user.id, actorLabel: user.username ?? String(user.id) }
  }
  return { actor: undefined, actorLabel: (req.context?.auditActor as string) ?? 'system' }
}

export async function writeAudit(
  req: PayloadRequest,
  entry: { action: string; targetCollection: string; targetId: string; details?: Doc },
) {
  await req.payload.create({
    collection: 'audit-log',
    data: { ...actorFor(req), ...entry, at: new Date().toISOString() },
    overrideAccess: true,
    req,
  })
}

/** afterChange + afterDelete hooks that record who did what to which document. */
export const auditHooks = (slug: CollectionSlug) => {
  const afterChange: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
    if (req.context?.skipAudit) return doc
    const fields = operation === 'create' ? [] : changedFields(doc, previousDoc)
    if (operation === 'update' && fields.length === 0) return doc
    await writeAudit(req, {
      action: `${slug}.${operation}`,
      targetCollection: slug,
      targetId: String(doc.id),
      details: operation === 'update' ? { fields } : undefined,
    })
    return doc
  }

  const afterDelete: CollectionAfterDeleteHook = async ({ doc, req }) => {
    if (req.context?.skipAudit) return doc
    await writeAudit(req, {
      action: `${slug}.delete`,
      targetCollection: slug,
      targetId: String(doc.id),
    })
    return doc
  }

  return { afterChange: [afterChange], afterDelete: [afterDelete] }
}
