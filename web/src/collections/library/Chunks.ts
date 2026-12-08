import type { CollectionConfig } from 'payload'

import { isAdminOrResearcher, nobody } from '@/access'

/**
 * Passages of library documents, written only by the ingestion job. The `embedding`
 * vector(1024) column and its HNSW index are added by raw SQL in the library migration
 * (Payload has no vector field), and read and written only through `src/lib/rag`.
 */
export const Chunks: CollectionConfig = {
  slug: 'chunks',
  labels: { singular: 'Chunk', plural: 'Chunks' },
  admin: {
    group: 'Data tables',
    useAsTitle: 'heading',
    defaultColumns: ['document', 'ordinal', 'page', 'heading', 'tokenCount'],
    description:
      'Read-only. The passages retrieval searches, in document order. Useful for spot-checking extraction.',
  },
  defaultSort: 'ordinal',
  access: {
    read: isAdminOrResearcher,
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'document',
          type: 'relationship',
          relationTo: 'documents',
          required: true,
          index: true,
          admin: { width: '50%' },
        },
        { name: 'ordinal', type: 'number', required: true, admin: { width: '15%' } },
        { name: 'page', type: 'number', admin: { width: '15%' } },
        { name: 'pageEnd', type: 'number', admin: { width: '20%' } },
      ],
    },
    { name: 'heading', type: 'text' },
    { name: 'text', type: 'textarea', required: true },
    {
      type: 'row',
      fields: [
        { name: 'tokenCount', type: 'number', admin: { width: '30%' } },
        { name: 'embeddingModel', type: 'text', index: true, admin: { width: '70%' } },
      ],
    },
  ],
}
