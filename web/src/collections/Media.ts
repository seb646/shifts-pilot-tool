import type { CollectionConfig } from 'payload'

import { isAdmin, isAdminOrResearcher } from '@/access'

/**
 * Admin-only uploads, stored in S3-compatible storage (MinIO locally).
 * Phase 4 adds the Documents collection for the literature library on the same storage.
 */
export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'Media file', plural: 'Media' },
  admin: { group: 'Data tables' },
  access: {
    read: isAdminOrResearcher,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
    },
  ],
  upload: true,
}
