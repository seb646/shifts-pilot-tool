'use client'

import { Button, toast } from '@payloadcms/ui'
import React, { useRef, useState } from 'react'

import type { ImportReport, ReportItem } from '@/lib/library/importer'

const Section = ({ title, items, hint }: { title: string; items: ReportItem[]; hint?: string }) =>
  items.length ? (
    <details className="library-import__section" open={items.length <= 12}>
      <summary>
        {title} ({items.length})
      </summary>
      {hint && <p>{hint}</p>}
      <ul>
        {items.map((i) => (
          <li key={`${i.origin}-${i.title}`}>
            {i.id ? <a href={`/admin/collections/documents/${i.id}`}>{i.title}</a> : i.title}
            {i.file && <> — <code>{i.file}</code></>}
            {i.note && <>: {i.note}</>} <small>({i.origin})</small>
          </li>
        ))}
      </ul>
    </details>
  ) : null

export function LibraryImportForm() {
  const form = useRef<HTMLFormElement>(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<ImportReport | null>(null)

  const submit = async (dryRun: boolean) => {
    if (!form.current?.reportValidity()) return
    const data = new FormData(form.current)
    if (dryRun) data.set('dryRun', '1')
    setBusy(true)
    try {
      const res = await fetch('/api/documents/import', { method: 'POST', body: data, credentials: 'include' })
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; report?: ImportReport }
      if (!res.ok || !body.report) {
        toast.error(body.message ?? 'The import failed.', { duration: 12000 })
        return
      }
      setReport(body.report)
      toast.success(dryRun ? 'Preview ready: nothing was written.' : 'Import finished. Processing has been queued.')
    } catch {
      toast.error('Couldn’t reach the server. Large zips can take several minutes; try the CLI import.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <form ref={form} className="library-import__form" onSubmit={(e) => e.preventDefault()}>
        <label>
          Spreadsheet(s), .xlsx or .csv
          <input type="file" name="sheets" accept=".xlsx,.csv" multiple required />
        </label>
        <label>
          PDFs as a .zip (optional, up to 300 MB)
          <input type="file" name="zip" accept=".zip" />
        </label>
        <div className="library-import__buttons">
          <Button buttonStyle="secondary" size="medium" margin={false} disabled={busy} onClick={() => submit(true)}>
            {busy ? 'Working…' : 'Preview'}
          </Button>
          <Button buttonStyle="primary" size="medium" margin={false} disabled={busy} onClick={() => submit(false)}>
            Import
          </Button>
        </div>
      </form>

      {report && (
        <section className="library-import__report" aria-live="polite">
          <h2>{report.dryRun ? 'Preview (nothing written)' : 'Import result'}</h2>
          <p>
            {report.rows} rows: {report.created.length} {report.dryRun ? 'to create' : 'created'},{' '}
            {report.updated.length} {report.dryRun ? 'to update' : 'updated'}, {report.unchanged} unchanged,{' '}
            {report.skipped.length} skipped, {report.held.length} held as excluded.
          </p>
          <Section
            title="Rows without their PDF"
            items={report.missingFiles}
            hint="These are created with status Failed. Upload the PDF to the document, then click Retry."
          />
          <Section title="Matches to confirm" items={report.weakMatches} />
          <Section title="Problems" items={report.problems} />
          <Section title="Web pages fetched from their URL" items={report.toFetch} />
          {report.unusedFiles.length > 0 && (
            <details className="library-import__section">
              <summary>PDFs with no spreadsheet row ({report.unusedFiles.length})</summary>
              <ul>
                {report.unusedFiles.map((f) => (
                  <li key={f}>
                    <code>{f}</code>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <Section title="Held as excluded" items={report.held} />
          <Section title="Skipped" items={report.skipped} />
          <Section title={report.dryRun ? 'To create' : 'Created'} items={report.created} />
          <Section title={report.dryRun ? 'To update' : 'Updated'} items={report.updated} />
        </section>
      )}
    </>
  )
}
