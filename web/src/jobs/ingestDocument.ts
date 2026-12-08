import type { TaskConfig } from 'payload'

import { ingestDocument } from '@/lib/library/ingest'

/**
 * Queued when a document gets a new file or URL, on Retry and Re-fetch, and by the importer.
 * Failures are recorded on the document (status Failed, with the reason) rather than retried
 * automatically: most are permanent (unreadable file), and an admin can click Retry.
 */
export const ingestDocumentTask: TaskConfig<{
  input: { documentId: number }
  output: { status: string; detail?: string }
}> = {
  slug: 'ingestDocument',
  label: 'Process library document',
  inputSchema: [{ name: 'documentId', type: 'number', required: true }],
  outputSchema: [
    { name: 'status', type: 'text', required: true },
    { name: 'detail', type: 'text' },
  ],
  retries: 0,
  handler: async ({ input, req }) => {
    const result = await ingestDocument(req.payload, input.documentId)
    return {
      output: {
        status: result.status,
        detail:
          result.status === 'failed' ? result.error : result.status === 'skipped' ? result.reason : `${result.chunks} chunks`,
      },
    }
  },
}
