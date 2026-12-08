import type { CollectionConfig } from 'payload'

import {
  adminOnlyField,
  canUseAdminPanel,
  isAdmin,
  isAdminOrSelf,
  isStaffOrSelf,
  staffOnlyField,
} from '@/access'
import { auditHooks } from '@/hooks/audit'
import { bulkCreateHandler, temporaryPasswordHandler } from '@/lib/admin/accountsAdmin'

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Account', plural: 'Accounts' },
  admin: {
    group: 'Pilot',
    useAsTitle: 'username',
    defaultColumns: ['username', 'role', 'status', 'cohort', 'createdAt'],
    description:
      'Participants sign up with a signup code. Usernames should be pseudonymous; no names or emails are collected.',
    components: {
      Description: '/components/admin/AccountActions#AccountsDescription',
      edit: { beforeDocumentControls: ['/components/admin/AccountActions#AccountActions'] },
    },
  },
  auth: {
    loginWithUsername: {
      allowEmailLogin: false,
      requireEmail: false,
      requireUsername: true,
    },
    // Per-username lockout. Per-IP limits are applied in the participant login action.
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
    tokenExpiration: 8 * 60 * 60,
    cookies: {
      sameSite: 'Lax',
      secure: process.env.NODE_ENV === 'production',
    },
  },
  access: {
    admin: canUseAdminPanel,
    create: isAdmin,
    read: isStaffOrSelf,
    update: isAdminOrSelf,
    delete: isAdmin,
    unlock: isAdmin,
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (data && typeof data.username === 'string') {
          data.username = data.username.trim().toLowerCase()
        }
        return data
      },
    ],
    ...auditHooks('users'),
  },
  endpoints: [
    { path: '/:id/temporary-password', method: 'post', handler: temporaryPasswordHandler },
    { path: '/bulk-create', method: 'post', handler: bulkCreateHandler },
  ],
  fields: [
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'participant',
      options: [
        { label: 'Admin', value: 'admin' },
        { label: 'Researcher (read-only)', value: 'researcher' },
        { label: 'Participant', value: 'participant' },
      ],
      saveToJWT: true,
      access: { create: adminOnlyField, update: adminOnlyField },
      admin: { position: 'sidebar' },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Withdrawal requested', value: 'withdrawal_requested' },
        { label: 'Withdrawn', value: 'withdrawn' },
      ],
      access: { create: adminOnlyField, update: adminOnlyField },
      admin: { position: 'sidebar', components: { Cell: '/components/admin/StatusPill#StatusCell' } },
    },
    {
      name: 'signupCode',
      type: 'relationship',
      relationTo: 'signup-codes',
      access: { create: adminOnlyField, update: adminOnlyField, read: staffOnlyField },
      admin: { position: 'sidebar', description: 'The code this participant signed up with.' },
    },
    {
      name: 'cohort',
      type: 'text',
      access: { create: adminOnlyField, update: adminOnlyField, read: staffOnlyField },
      admin: { position: 'sidebar', description: 'Copied from the signup code at signup.' },
    },
    {
      name: 'institution',
      type: 'select',
      options: [
        { label: 'University of Toronto', value: 'uoft' },
        { label: 'York University', value: 'york' },
        { label: 'Other', value: 'other' },
      ],
      access: { create: adminOnlyField, update: adminOnlyField },
      admin: {
        position: 'sidebar',
        description: 'Set from survey question I.1 when the participant submits.',
      },
    },
    {
      name: 'mustChangePassword',
      type: 'checkbox',
      defaultValue: false,
      label: 'Must change password at next sign-in',
      access: { create: adminOnlyField, update: adminOnlyField },
      admin: {
        position: 'sidebar',
        description: 'Set by “Set temporary password” and bulk creation. Cleared when the participant chooses a new one.',
      },
    },
  ],
}
