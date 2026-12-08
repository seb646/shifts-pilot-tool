import type { CollectionConfig } from 'payload'

import { isAdmin, nobody } from '@/access'

/** Append-only record of admin actions on accounts, data and (later) survey versions. */
export const AuditLog: CollectionConfig = {
  slug: 'audit-log',
  labels: { singular: 'Audit log entry', plural: 'Audit log' },
  admin: {
    group: 'System',
    useAsTitle: 'action',
    defaultColumns: ['at', 'actorLabel', 'action', 'targetCollection', 'targetId'],
    description: 'Written automatically. Entries cannot be edited or deleted.',
  },
  defaultSort: '-at',
  access: {
    read: isAdmin,
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  fields: [
    {
      name: 'at',
      type: 'date',
      required: true,
      index: true,
      admin: { date: { pickerAppearance: 'dayAndTime' } },
    },
    { name: 'actor', type: 'relationship', relationTo: 'users' },
    {
      name: 'actorLabel',
      type: 'text',
      admin: { description: 'Username at the time, or "signup"/"system".' },
    },
    { name: 'action', type: 'text', required: true, index: true },
    { name: 'targetCollection', type: 'text', required: true },
    { name: 'targetId', type: 'text', required: true, index: true },
    { name: 'details', type: 'json' },
  ],
}
