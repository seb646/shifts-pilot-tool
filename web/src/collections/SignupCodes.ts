import type { CollectionConfig } from 'payload'

import { isAdmin, isAdminOrResearcher } from '@/access'
import { auditHooks } from '@/hooks/audit'

/** Codes are compared case-insensitively; they are stored upper-case with spaces removed. */
export const normalizeCode = (code: string) => code.replace(/\s+/g, '').toUpperCase()

export const SignupCodes: CollectionConfig = {
  slug: 'signup-codes',
  admin: {
    group: 'Accounts',
    useAsTitle: 'code',
    defaultColumns: ['code', 'label', 'cohort', 'useCount', 'maxUses', 'expiresAt', 'active'],
    description: 'Show a code on screen in a session; participants enter it to create an account.',
  },
  access: {
    read: isAdminOrResearcher,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (data && typeof data.code === 'string') data.code = normalizeCode(data.code)
        return data
      },
    ],
    ...auditHooks('signup-codes'),
  },
  fields: [
    {
      name: 'code',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      validate: (value: string | null | undefined) =>
        !value || /^[A-Z0-9-]{4,32}$/.test(normalizeCode(value))
          ? true
          : 'Use 4–32 letters, digits or hyphens.',
      admin: { description: 'Case doesn’t matter; stored in capitals.' },
    },
    {
      name: 'label',
      type: 'text',
      admin: { description: 'For the team, e.g. "U of T EEB workshop, Jan 14".' },
    },
    {
      name: 'cohort',
      type: 'text',
      admin: { description: 'Copied onto each participant who signs up with this code.' },
    },
    {
      name: 'expiresAt',
      type: 'date',
      admin: {
        position: 'sidebar',
        date: { pickerAppearance: 'dayAndTime' },
        description: 'Leave empty for no expiry.',
      },
    },
    {
      name: 'maxUses',
      type: 'number',
      min: 1,
      admin: { position: 'sidebar', description: 'Leave empty for unlimited.' },
    },
    {
      name: 'useCount',
      type: 'number',
      defaultValue: 0,
      required: true,
      access: { create: () => false, update: () => false },
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      admin: { position: 'sidebar' },
    },
  ],
}
