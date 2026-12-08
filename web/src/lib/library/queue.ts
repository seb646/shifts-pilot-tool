import type { Payload, PayloadRequest } from 'payload'

/** Library processing runs on its own job queue, so it never delays other jobs. */
export const LIBRARY_QUEUE = 'library'

export async function queueIngest(payload: Payload, documentId: number, { req }: { req?: PayloadRequest } = {}) {
  await payload.jobs.queue({
    task: 'ingestDocument',
    input: { documentId },
    queue: LIBRARY_QUEUE,
    ...(req ? { req } : {}),
  })
}
