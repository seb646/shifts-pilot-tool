import type { TaskConfig } from 'payload'

import { generateReport } from '@/lib/feedback/generate'

/**
 * Queued on submit (and by Regenerate or a participant's "Try again"). Failures are stored
 * on the report (status Failed, with the reason) rather than retried automatically; the
 * results page and the admin panel both offer a retry.
 */
export const generateReportTask: TaskConfig<{
  input: { responseId: number }
  output: { status: string; detail?: string }
}> = {
  slug: 'generateReport',
  label: 'Generate AI feedback report',
  inputSchema: [{ name: 'responseId', type: 'number', required: true }],
  outputSchema: [
    { name: 'status', type: 'text', required: true },
    { name: 'detail', type: 'text' },
  ],
  retries: 0,
  handler: async ({ input, req }) => {
    const result = await generateReport(req.payload, input.responseId)
    return { output: { status: result.status, detail: result.error } }
  },
}
