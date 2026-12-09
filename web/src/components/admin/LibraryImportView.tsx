import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { userIsAdmin } from '@/access'

import { LibraryImportForm } from './LibraryImportForm'

/** /admin/library/import: bulk import from the library spreadsheet plus a zip of PDFs. */
export function LibraryImportView({ initPageResult, params, searchParams }: AdminViewServerProps) {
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
      <Gutter className="library-import">
        <nav className="shifts-crumbs" aria-label="Breadcrumb">
          <Link href="/admin/collections/documents">Documents</Link> <span aria-hidden="true">/</span>{' '}
          Import spreadsheet
        </nav>
        <div className="shifts-page-head">
          <div>
            <h1>Import library spreadsheet</h1>
          </div>
        </div>
        {allowed ? (
          <>
            {/* How matching works: a note for the form, not part of the page header. */}
            <p className="shifts-form-intro">
              Choose the spreadsheet(s) and, optionally, a .zip of the PDFs. Rows are matched to PDFs
              by the File Name column, then by author and year (“Bauer and Scheim 2019”), then by
              title for saved web pages. Rows marked Removed, DUPLICATE or Tool background are
              skipped; “Not open access?” rows are held as excluded. Importing again updates documents
              instead of duplicating them. Preview first to see what will happen.
            </p>
            <LibraryImportForm />
          </>
        ) : (
          <p>Only admins can import documents.</p>
        )}
      </Gutter>
    </DefaultTemplate>
  )
}
