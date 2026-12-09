import type { CollectionConfig, Field, GlobalConfig } from 'payload'

/**
 * Admin-wide tidy-ups applied to every collection and global in payload.config.ts, so each
 * collection file doesn't have to repeat them:
 *
 * - Sentence-case labels. Payload turns field names into Title Case ("Use Count", "Target Id");
 *   fields without a label of their own get "Use count", "Target ID" instead.
 * - Relationship columns use RelationCell. Payload's own relationship cell fetches the related
 *   titles in the browser and stays on "Loading…" or "<No Section>" in this app.
 * - Checkbox columns read "Yes" / "No" rather than a true / false code chip, and empty text
 *   columns show a dash rather than "<No Generation Model>".
 */

const ACRONYMS: Record<string, string> = {
  id: 'ID',
  url: 'URL',
  doi: 'DOI',
  ai: 'AI',
  api: 'API',
  csv: 'CSV',
  pdf: 'PDF',
  edi: 'EDI',
  edia: 'EDIA',
}

/** "useCount" → "Use count", "targetId" → "Target ID". */
export function sentenceLabel(name: string) {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
  return words
    .map((word, i) => {
      const lower = word.toLowerCase()
      if (ACRONYMS[lower]) return ACRONYMS[lower]
      return i === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower
    })
    .join(' ')
}

const RELATION_CELL = '/components/admin/Cells#RelationCell'
const BOOL_CELL = '/components/admin/Cells#BoolCell'
const PLAIN_CELL = '/components/admin/Cells#PlainCell'
const TEXT_TYPES = new Set(['text', 'textarea', 'number', 'email'])

/** The parts of a field config this file reads or sets, whatever the field's type. */
type AnyField = {
  name?: string
  label?: unknown
  type: string
  relationTo?: unknown
  hasMany?: boolean
  fields?: Field[]
  tabs?: { name?: string; label?: unknown; fields: Field[] }[]
  blocks?: { fields: Field[] }[]
  admin?: { components?: Record<string, unknown> } & Record<string, unknown>
}

const setCell = (field: AnyField, cell: string) => {
  if (field.admin?.components?.Cell) return
  field.admin = { ...field.admin, components: { ...field.admin?.components, Cell: cell } }
}

/**
 * Walks a field list. `listLevel` is true for fields that can be list columns (top level, or
 * inside unnamed rows, collapsibles and tabs); only those get custom cells.
 */
function polishFields(fields: Field[] | undefined, listLevel: boolean, titleField?: string) {
  for (const raw of fields ?? []) {
    const field = raw as unknown as AnyField
    if (field.name && field.label === undefined && field.type !== 'tabs') {
      field.label = sentenceLabel(field.name)
    }
    if (listLevel && field.name) {
      if (field.type === 'relationship' && typeof field.relationTo === 'string') setCell(field, RELATION_CELL)
      if (field.type === 'checkbox') setCell(field, BOOL_CELL)
      // A dash instead of "<No Generation Model>"; the title column keeps Payload's own cell.
      if (TEXT_TYPES.has(field.type) && field.name !== titleField && !field.hasMany)
        setCell(field, PLAIN_CELL)
    }
    switch (field.type) {
      case 'row':
      case 'collapsible':
        polishFields(field.fields, listLevel, titleField)
        break
      case 'group':
      case 'array':
        polishFields(field.fields, listLevel && !field.name, titleField)
        break
      case 'tabs':
        for (const tab of field.tabs ?? []) {
          if (tab.name && tab.label === undefined) tab.label = sentenceLabel(tab.name)
          polishFields(tab.fields, listLevel && !tab.name, titleField)
        }
        break
      case 'blocks':
        for (const block of field.blocks ?? []) polishFields(block.fields, false)
        break
    }
  }
}

// The sidebar is our own (components/admin/NavLinks.tsx), so Payload's generated collection and
// global lists are turned off. Pages stay reachable by URL and from the sidebar's links.
export function polishCollections(collections: CollectionConfig[]) {
  for (const c of collections) {
    polishFields(c.fields, true, c.admin?.useAsTitle)
    c.admin = { ...c.admin, group: false }
  }
  return collections
}

export function polishGlobals(globals: GlobalConfig[]) {
  for (const g of globals) {
    polishFields(g.fields, false)
    g.admin = { ...g.admin, group: false }
  }
  return globals
}

/**
 * Sentence case for the Payload interface text people see in this admin (en). Payload's
 * defaults are Title Case ("Create New", "Change Password"); everything else here is sentence
 * case, as on the participant site.
 */
export const adminTranslations = {
  en: {
    general: {
      addBelow: 'Add below',
      addFilter: 'Add filter',
      applyChanges: 'Apply changes',
      clearAll: 'Clear all',
      copyField: 'Copy field',
      copyRow: 'Copy row',
      createdAt: 'Created',
      createNew: 'Create new',
      deletedAt: 'Deleted',
      lastModified: 'Last modified',
      moveDown: 'Move down',
      moveUp: 'Move up',
      newPassword: 'New password',
      noResultsFound: 'Nothing here yet',
      noResultsDescription: 'None exist yet, or none match your search and filters.',
      notFound: 'Not found',
      pasteField: 'Paste field',
      pasteRow: 'Paste row',
      payloadSettings: 'Preferences',
      perPage: 'Per page: {{limit}}',
      permanentlyDelete: 'Permanently delete',
      resetPreferences: 'Reset preferences',
      saveChanges: 'Save changes',
      updatedAt: 'Updated',
    },
    authentication: {
      changePassword: 'Change password',
      confirmPassword: 'Confirm password',
      forceUnlock: 'Force unlock',
      forgotPassword: 'Forgot password',
      lockUntil: 'Locked until',
      loginAttempts: 'Sign-in attempts',
      login: 'Sign in',
      newPassword: 'New password',
      resetPassword: 'Reset password',
    },
    fields: {
      addRelationship: 'Add relationship',
      addUpload: 'Add upload',
      collapseAll: 'Collapse all',
      editRelationship: 'Edit relationship',
      removeRelationship: 'Remove relationship',
      removeUpload: 'Remove upload',
      showAll: 'Show all',
      swapRelationship: 'Swap relationship',
      swapUpload: 'Swap upload',
    },
    upload: {
      bulkUpload: 'Bulk upload',
      editImage: 'Edit image',
      fileName: 'File name',
      fileSize: 'File size',
      focalPoint: 'Focal point',
    },
    version: {
      compareVersions: 'Compare versions',
      currentDraft: 'Current draft',
      currentlyPublished: 'Currently published',
      previousVersion: 'Previous version',
      saveDraft: 'Save draft',
    },
  },
}
