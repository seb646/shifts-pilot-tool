import Link from 'next/link'
import React from 'react'

// Payload shows "<No Label>" for an empty cell. The mockups use a dash.

const dash = <span className="shifts-empty" aria-label="None">—</span>

/**
 * What Payload passes every list cell. When the cell is the row's linked column (the first
 * one), `link` is set and the cell must render the link to the document itself.
 */
type CellProps = {
  cellData?: unknown
  link?: boolean
  linkURL?: string
  collectionSlug?: string
  rowData?: { id?: number | string }
}

/** Wraps a cell's content in the row's link when this is the linked column. */
function linked(props: CellProps, content: React.ReactNode) {
  if (!props.link) return content
  const id = props.rowData?.id
  const href =
    props.linkURL ??
    (props.collectionSlug && id != null
      ? `/admin/collections/${props.collectionSlug}/${encodeURIComponent(String(id))}`
      : null)
  return href ? <Link href={href}>{content}</Link> : content
}

/** Text or number cell that shows a dash when empty. */
export function PlainCell(props: CellProps) {
  const { cellData } = props
  if (cellData === null || cellData === undefined || cellData === '') return linked(props, dash)
  return linked(props, <span>{String(cellData)}</span>)
}

/** Date cell, "Mar 31, 2027", with a dash when empty. */
export function DayCell(props: CellProps) {
  const { cellData } = props
  if (typeof cellData !== 'string' || !cellData) return linked(props, dash)
  const d = new Date(cellData)
  if (Number.isNaN(d.getTime())) return linked(props, dash)
  return linked(
    props,
    <time dateTime={cellData}>
      {d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
    </time>,
  )
}

const INSTITUTIONS: Record<string, string> = { uoft: 'U of T', york: 'York', other: 'Other' }

/** Institution select cell: the short name ("U of T"), with a dash when empty. */
export function InstitutionCell(props: CellProps) {
  const { cellData } = props
  if (typeof cellData !== 'string' || !cellData) return linked(props, dash)
  return linked(props, <span>{INSTITUTIONS[cellData] ?? cellData}</span>)
}

type Ref = number | string | { id: number | string; [key: string]: unknown } | null | undefined

/**
 * Relationship column cell (set on every relationship field by lib/admin/polish.ts): the related
 * document's title, looked up on the server. Payload's own cell fetches titles in the browser
 * and stays on "Loading…" in this app.
 */
export async function RelationCell(
  props: CellProps & {
    cellData?: Ref | Ref[]
    field?: { relationTo?: unknown }
    payload?: import('payload').Payload
  },
) {
  const { cellData, field, payload } = props
  const relationTo = field?.relationTo
  const refs = (Array.isArray(cellData) ? cellData : [cellData]).filter((r) => r != null) as NonNullable<Ref>[]
  if (!refs.length || !payload || typeof relationTo !== 'string') return linked(props, dash)
  const config = payload.collections[relationTo as import('payload').CollectionSlug]?.config
  const titleField = config?.admin?.useAsTitle ?? 'id'
  const titles = await Promise.all(
    refs.map(async (ref) => {
      if (typeof ref === 'object' && ref[titleField] != null && ref[titleField] !== '') return String(ref[titleField])
      const id = typeof ref === 'object' ? ref.id : ref
      const doc = await payload
        .findByID({
          collection: relationTo as import('payload').CollectionSlug,
          id,
          depth: 0,
          select: { [titleField]: true } as never,
        })
        .catch(() => null)
      const title = doc ? (doc as Record<string, unknown>)[titleField] : null
      return title != null && title !== '' ? String(title) : `#${id}`
    }),
  )
  const text = titles.join(', ')
  return linked(
    props,
    <span className="shifts-relcell" title={text}>
      {text}
    </span>,
  )
}

/** Checkbox column cell: "Yes", or a quiet "No". */
export function BoolCell(props: CellProps) {
  return linked(props, props.cellData ? <span>Yes</span> : <span className="shifts-empty">No</span>)
}
