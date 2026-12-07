/**
 * Creates the S3 bucket named in S3_BUCKET if it doesn't exist yet.
 * Works with RustFS locally and any S3-compatible store (e.g. at U of T).
 *
 *   pnpm bucket
 */
import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3'

const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY, S3_REGION } = process.env

if (!S3_ENDPOINT || !S3_BUCKET) {
  console.log('S3_ENDPOINT / S3_BUCKET not set; skipping bucket check.')
  process.exit(0)
}

const client = new S3Client({
  endpoint: S3_ENDPOINT,
  region: S3_REGION || 'us-east-1',
  forcePathStyle: true,
  credentials: { accessKeyId: S3_ACCESS_KEY || '', secretAccessKey: S3_SECRET_KEY || '' },
})

async function main() {
  // Storage may still be starting; retry for up to ~30 seconds.
  for (let attempt = 1; ; attempt++) {
    try {
      await client.send(new HeadBucketCommand({ Bucket: S3_BUCKET }))
      console.log(`Bucket "${S3_BUCKET}" exists.`)
      return
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
      if (status === 404) {
        await client.send(new CreateBucketCommand({ Bucket: S3_BUCKET }))
        console.log(`Created bucket "${S3_BUCKET}".`)
        return
      }
      if (attempt >= 15) throw err
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error('Could not reach object storage:', err)
    process.exit(1)
  },
)
