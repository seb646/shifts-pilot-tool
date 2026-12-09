import type { CollectionConfig } from 'payload'

import { isAdmin, isAdminOrResearcher } from '@/access'
import { auditHooks } from '@/hooks/audit'
import { CODE_EXAMPLE, generateCode } from '@/lib/signupCode'

/**
 * Codes are compared case-insensitively. They are stored upper-case, with each run of
 * spaces turned into a hyphen ("pilot feb 2027" → "PILOT-FEB-2027"), repeated hyphens
 * collapsed and hyphens trimmed from the ends.
 */
export const normalizeCode = (code: string) =>
  code
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')

export const SignupCodes: CollectionConfig = {
  slug: 'signup-codes',
  labels: { singular: 'Signup code', plural: 'Signup codes' },
  admin: {
    useAsTitle: 'code',
    defaultColumns: ['code', 'label', 'cohort', 'useCount', 'expiresAt', 'status', 'actions'],
    components: {
      // "New signup code" under the table, as in the mockups (admins only).
      afterList: ['/components/admin/SignupCodeAdmin#NewSignupCodePanel'],
    },
  },
  access: {
    read: isAdminOrResearcher,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: {
    beforeValidate: [
      async ({ data, operation, req }) => {
        if (data && typeof data.code === 'string') data.code = normalizeCode(data.code)
        // A new code left blank gets a generated one (the list's "New signup code" form).
        if (data && operation === 'create' && !data.code) {
          for (let tries = 0; tries < 8 && !data.code; tries++) {
            const candidate = generateCode()
            const { totalDocs } = await req.payload.count({
              collection: 'signup-codes',
              where: { code: { equals: candidate } },
              req,
            })
            if (!totalDocs) data.code = candidate
          }
        }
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
      admin: {
        description: `e.g., ${CODE_EXAMPLE}`,
        components: { Field: '/components/admin/SignupCodeField#SignupCodeField' },
      },
    },
    {
      name: 'label',
      type: 'text',
      admin: {
        description: 'For the team, e.g. "University of Toronto EEB workshop, Jan 14".',
        components: { Cell: '/components/admin/Cells#PlainCell' },
      },
    },
    {
      name: 'cohort',
      type: 'text',
      admin: {
        description: 'Copied onto each participant who signs up with this code.',
        components: { Cell: '/components/admin/Cells#PlainCell' },
      },
    },
    {
      name: 'expiresAt',
      type: 'date',
      label: 'Expires',
      admin: {
        position: 'sidebar',
        date: { pickerAppearance: 'dayAndTime' },
        description: 'Leave empty for no expiry.',
        components: { Cell: '/components/admin/Cells#DayCell' },
      },
    },
    {
      name: 'maxUses',
      type: 'number',
      min: 1,
      admin: {
        position: 'sidebar',
        description: 'Leave empty for unlimited.',
        components: { Cell: '/components/admin/Cells#PlainCell' },
      },
    },
    {
      name: 'useCount',
      type: 'number',
      label: 'Uses',
      defaultValue: 0,
      required: true,
      access: { create: () => false, update: () => false },
      admin: {
        position: 'sidebar',
        readOnly: true,
        // "12 / 40": uses against the maximum.
        components: { Cell: '/components/admin/SignupCodeAdmin#UsesCell' },
      },
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      admin: { position: 'sidebar', components: { Cell: '/components/admin/StatusPill#SignupCodeStatusCell' } },
    },
    // List-only columns: they hold no data and don't show in the edit form.
    {
      name: 'status',
      type: 'ui',
      label: 'Status',
      admin: {
        components: { Cell: '/components/admin/StatusPill#SignupCodeStatusCell' },
      },
    },
    {
      name: 'actions',
      type: 'ui',
      label: 'Actions',
      admin: {
        components: { Cell: '/components/admin/SignupCodeAdmin#CodeActionsCell' },
      },
    },
  ],
}
