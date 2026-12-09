import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { userIsAdmin } from '@/access'

import { BulkAccountsForm } from './BulkAccountsForm'

/** /admin/accounts/bulk: participant accounts from a list of usernames, with temporary passwords. */
export function BulkAccountsView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, visibleEntities, permissions, locale } = initPageResult
  if (!req.user) redirect('/admin/login')
  const allowed = userIsAdmin(req.user as never)

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter className="shifts-bulk">
        <nav className="shifts-crumbs" aria-label="Breadcrumb">
          <Link href="/admin/collections/users">Accounts</Link> <span aria-hidden="true">/</span> Create in bulk
        </nav>
        <div className="shifts-page-head">
          <div>
            <h1>Create accounts in bulk</h1>
          </div>
        </div>
        {allowed ? (
          <>
            {/* What the form does: a note for the form, not part of the page header. */}
            <p className="shifts-form-intro">
              For a session where participants shouldn’t sign up themselves. Paste usernames (one per
              line) or choose a CSV whose first column is the username. Each account gets a temporary
              password that the participant changes when they first sign in. Usernames should be
              pseudonymous: no names or emails.
            </p>
            <BulkAccountsForm />
          </>
        ) : (
          <p>Only admins can create accounts.</p>
        )}
      </Gutter>
    </DefaultTemplate>
  )
}
