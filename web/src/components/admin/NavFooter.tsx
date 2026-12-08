import type { PayloadRequest } from 'payload'
import Link from 'next/link'
import React from 'react'

import { NavEnhancer } from './NavEnhancer'

type Props = {
  payload?: PayloadRequest['payload']
  user?: { username?: string | null; email?: string | null } | null
}

const count = async (fn: () => Promise<{ totalDocs: number }>) => {
  try {
    return (await fn()).totalDocs
  } catch {
    // The badges are a convenience; the sidebar still renders without them.
    return 0
  }
}

/**
 * The bottom of the admin sidebar: who is signed in and a Log out button, in place of
 * Payload's logout icon. It also carries the counts for the sidebar badges (open withdrawal
 * requests, library documents that failed to process).
 */
export async function NavFooter({ payload, user }: Props) {
  const [openWithdrawals, failedDocuments] =
    payload && user
      ? await Promise.all([
          count(() =>
            payload.count({ collection: 'withdrawal-requests', where: { status: { equals: 'open' } } }),
          ),
          count(() => payload.count({ collection: 'documents', where: { status: { equals: 'failed' } } })),
        ])
      : [0, 0]
  const name = user?.username || user?.email || 'admin'

  return (
    <div className="shifts-nav-footer">
      <p>
        <span className="shifts-nav-footer__label">Signed in as</span>{' '}
        <strong>{name}</strong>
      </p>
      {/* No prefetch: the logout page signs you out when it loads. */}
      <Link className="shifts-nav-footer__logout" href="/admin/logout" prefetch={false}>
        Log out
      </Link>
      <NavEnhancer openWithdrawals={openWithdrawals} failedDocuments={failedDocuments} />
    </div>
  )
}
