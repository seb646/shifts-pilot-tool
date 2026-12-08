import fs from 'node:fs/promises'
import path from 'node:path'

import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import type { Payload } from 'payload'

import type { Document } from '@/payload-types'

/** Library PDFs live under this prefix in the bucket. */
export const LIBRARY_PREFIX = 'library'

export const s3Configured = () => Boolean(process.env.S3_ENDPOINT && process.env.S3_BUCKET)

let client: S3Client | null = null
const s3 = () =>
  (client ??= new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION || 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY || '',
      secretAccessKey: process.env.S3_SECRET_KEY || '',
    },
  }))

/** The bytes of a document's uploaded PDF, from object storage (or local disk in development). */
export async function readDocumentFile(payload: Payload, doc: Document): Promise<Buffer> {
  if (!doc.filename) throw new Error('The document has no file.')
  if (s3Configured()) {
    const prefix = (doc as { prefix?: string | null }).prefix ?? LIBRARY_PREFIX
    const res = await s3().send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: path.posix.join(prefix, doc.filename),
      }),
    )
    return Buffer.from(await res.Body!.transformToByteArray())
  }
  const dir = payload.collections.documents.config.upload.staticDir!
  return fs.readFile(path.join(dir, doc.filename))
}
