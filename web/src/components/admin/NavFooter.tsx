import type { PayloadRequest } from 'payload'
import Link from 'next/link'
import React from 'react'

import { NavEnhancer } from './NavEnhancer'
import { NavBottom } from './NavLinks'

type Props = {
  payload?: PayloadRequest['payload']
  user?: { username?: string | null; email?: string | null } | null
}

/**
 * The bottom of the admin sidebar: who is signed in and a Log out button, in place of
 * Payload's logout icon, with Settings just above it.
 */
export function NavFooter({ user }: Props) {
  const name = user?.username || user?.email || 'admin'

  return (
    <>
      <NavBottom />
      <div className="shifts-nav-footer">
        <p>
          <span className="shifts-nav-footer__label">Signed in as</span> <strong>{name}</strong>
        </p>
        {/* No prefetch: the logout page signs you out when it loads. */}
        <Link className="shifts-nav-footer__logout" href="/admin/logout" prefetch={false}>
          Log out
        </Link>
        <NavEnhancer />
      </div>
    </>
  )
}
