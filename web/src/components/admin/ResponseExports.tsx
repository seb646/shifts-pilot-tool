import type { ServerProps } from 'payload'
import React from 'react'

import { userIsStaff } from '@/access'
import { exportCohorts } from '@/lib/admin/exports'

/**
 * "Export CSV" above the Responses table (admins and researchers): closed by default, it opens
 * to the filters and the two formats. A plain GET form, so the browser downloads the file with
 * the session cookie.
 */
export async function ResponseExports({ payload, user }: ServerProps) {
  if (!userIsStaff(user as never)) return null
  const cohorts = await exportCohorts(payload)
  return (
    <details className="shifts-card shifts-export">
      <summary>
        <span className="shifts-export__title">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
          </svg>
          Export CSV
        </span>
        <span className="shifts-export__hint">Submitted responses, by cohort, institution or date</span>
        <svg className="shifts-export__chevron" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <form method="get" action="/api/responses/export">
      <fieldset>
        <legend className="visually-hidden">Export submitted responses</legend>
        <div className="shifts-export__fields">
          <label>
            Cohort
            <select name="cohort" defaultValue="">
              <option value="">All cohorts</option>
              {cohorts.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Institution
            <select name="institution" defaultValue="">
              <option value="">All</option>
              <option value="uoft">University of Toronto</option>
              <option value="york">York University</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>
            Submitted from
            <input type="date" name="from" />
          </label>
          <label>
            to
            <input type="date" name="to" />
          </label>
          <div className="shifts-export__buttons">
            <button type="submit" name="format" value="wide" className="shifts-btn shifts-btn--primary">
              Export wide CSV
            </button>
            <button type="submit" name="format" value="long" className="shifts-btn">
              Export long CSV
            </button>
          </div>
        </div>
        <p className="shifts-muted shifts-small">
          Wide: one row per response with section percentages, bands and every answer. Long: one row
          per answer. Participant IDs only, never usernames; pending withdrawals are left out. Each
          export is recorded in the audit log. Column guide: docs/export-columns.md.
        </p>
      </fieldset>
      </form>
    </details>
  )
}
