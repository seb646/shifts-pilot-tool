import type { CollectionConfig } from 'payload'

import { isAdmin, isAdminOrResearcher } from '@/access'
import { auditHooks } from '@/hooks/audit'
import { completeHandler, previewHandler } from '@/lib/admin/withdrawals'
import { participantIdFor } from '@/lib/participants'

/**
 * Created by the participant "Withdraw from the study" action (with overrideAccess). Admins
 * complete a request from its page, which deletes or anonymizes the participant's data (per
 * Withdrawal settings) and removes the account, in one transaction.
 */
export const WithdrawalRequests: CollectionConfig = {
  slug: 'withdrawal-requests',
  labels: { singular: 'Withdrawal request', plural: 'Withdrawals' },
  admin: {
    group: 'Pilot',
    useAsTitle: 'participantId',
    defaultColumns: ['participantId', 'status', 'requestedAt', 'outcome', 'completedAt'],
    description:
      'Data-removal requests filed by participants. Open a request to see what will be removed, then complete it. Each completed withdrawal is recorded in the audit log.',
  },
  defaultSort: '-requestedAt',
  access: {
    read: isAdminOrResearcher,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: {
    ...auditHooks('withdrawal-requests'),
    beforeChange: [
      ({ data, operation }) => {
        if (operation === 'create' && data.user != null && !data.participantId) {
          data.participantId = participantIdFor(typeof data.user === 'object' ? data.user.id : data.user)
        }
        return data
      },
    ],
  },
  endpoints: [
    { path: '/:id/preview', method: 'get', handler: previewHandler },
    { path: '/:id/complete', method: 'post', handler: completeHandler },
  ],
  fields: [
    {
      name: 'completion',
      type: 'ui',
      admin: { components: { Field: '/components/admin/WithdrawalPanel#WithdrawalPanel' } },
    },
    {
      name: 'participantId',
      type: 'text',
      index: true,
      admin: { readOnly: true, description: 'Kept after the account is removed.' },
    },
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: {
        readOnly: true,
        description: 'Empty once the withdrawal is completed and the account removed.',
      },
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
      // Changed only by “Complete withdrawal”, so a request is never marked done without its data removed.
      admin: { position: 'sidebar', readOnly: true, components: { Cell: '/components/admin/StatusPill#StatusCell' } },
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
      name: 'outcome',
      type: 'select',
      options: [
        { label: 'Deleted', value: 'deleted' },
        { label: 'Anonymized', value: 'anonymized' },
      ],
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'removed',
      type: 'json',
      admin: { hidden: true, description: 'Counts of what was removed or anonymized.' },
    },
    {
      name: 'notes',
      type: 'textarea',
    },
  ],
}
