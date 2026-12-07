import type { CollectionConfig } from 'payload'

import { isAdmin, isAdminOrResearcher } from '@/access'
import { auditHooks } from '@/hooks/audit'

/**
 * Created by the participant "Withdraw from the study" action (with overrideAccess).
 * Completing a withdrawal (removing data) is built in Phase 6; here admins can review
 * requests and record notes.
 */
export const WithdrawalRequests: CollectionConfig = {
  slug: 'withdrawal-requests',
  admin: {
    group: 'Accounts',
    useAsTitle: 'id',
    defaultColumns: ['user', 'status', 'requestedAt', 'completedAt'],
    description: 'Data-removal requests filed by participants.',
  },
  access: {
    read: isAdminOrResearcher,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: auditHooks('withdrawal-requests'),
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'requestedAt',
      type: 'date',
      required: true,
      defaultValue: () => new Date().toISOString(),
      admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'open',
      options: [
        { label: 'Open', value: 'open' },
        { label: 'Completed', value: 'completed' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'completedBy',
      type: 'relationship',
      relationTo: 'users',
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'completedAt',
      type: 'date',
      admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'notes',
      type: 'textarea',
    },
  ],
}
