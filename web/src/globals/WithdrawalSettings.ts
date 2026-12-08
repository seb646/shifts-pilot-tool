import type { GlobalConfig } from 'payload'

import { isAdmin, isAdminOrResearcher } from '@/access'
import { changedFields, writeAudit } from '@/hooks/audit'

export type WithdrawalMode = 'delete' | 'anonymize'

/** How "Complete withdrawal" treats a participant's data (an open decision for the SHIFTS team). */
export const WithdrawalSettings: GlobalConfig = {
  slug: 'withdrawal-settings',
  label: 'Withdrawal settings',
  admin: {
    group: 'System',
    description:
      'Applies to withdrawals completed from now on. Keep it in line with the consent form. Backups and exports made before a withdrawal are not changed by either option.',
  },
  access: { read: isAdminOrResearcher, update: isAdmin },
  versions: { max: 25 },
  hooks: {
    afterChange: [
      async ({ doc, previousDoc, req }) => {
        const fields = changedFields(doc, previousDoc)
        if (fields.length)
          await writeAudit(req, {
            action: 'withdrawal-settings.update',
            targetCollection: 'withdrawal-settings',
            targetId: 'global',
            details: { fields, mode: doc.mode },
          })
        return doc
      },
    ],
  },
  fields: [
    {
      name: 'mode',
      type: 'radio',
      required: true,
      defaultValue: 'delete',
      options: [
        {
          label: 'Delete: remove the response, answers, scores, report and account',
          value: 'delete',
        },
        {
          label:
            'Anonymize: keep submitted answers and scores under a new random ID (with cohort and institution); remove the report, any unsubmitted response and the account',
          value: 'anonymize',
        },
      ],
    },
  ],
}
