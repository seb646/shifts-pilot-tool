import type { Payload } from 'payload'
import React from 'react'

import { NavMain } from './NavLinks'

const count = async (fn: () => Promise<{ totalDocs: number }>) => {
  try {
    return (await fn()).totalDocs
  } catch {
    // The badges are a convenience; the sidebar still renders without them.
    return 0
  }
}

/** beforeNavLinks: the sidebar's links, with the counts for its badges. */
export async function NavMenu({ payload, user }: { payload?: Payload; user?: unknown }) {
  const [openWithdrawals, failedDocuments] =
    payload && user
      ? await Promise.all([
          count(() => payload.count({ collection: 'withdrawal-requests', where: { status: { equals: 'open' } } })),
          count(() => payload.count({ collection: 'documents', where: { status: { equals: 'failed' } } })),
        ])
      : [0, 0]
  return <NavMain openWithdrawals={openWithdrawals} failedDocuments={failedDocuments} />
}
