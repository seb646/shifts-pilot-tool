import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { AuditLog } from './collections/AuditLog'
import { Media } from './collections/Media'
import { SignupCodes } from './collections/SignupCodes'
import { Users } from './collections/Users'
import { Answers } from './collections/survey/Answers'
import { Responses } from './collections/survey/Responses'
import { Scores } from './collections/survey/Scores'
import { SurveyQuestions } from './collections/survey/SurveyQuestions'
import { SurveySections } from './collections/survey/SurveySections'
import { SurveyVersions } from './collections/survey/SurveyVersions'
import { WithdrawalRequests } from './collections/WithdrawalRequests'
import { ResultsContent } from './globals/ResultsContent'
import { ScoringSettings } from './globals/ScoringSettings'
import { migrations } from './migrations'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const s3Configured = Boolean(process.env.S3_ENDPOINT && process.env.S3_BUCKET)

export default buildConfig({
  serverURL: process.env.APP_URL || '',
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      titleSuffix: ' · SHIFTS Tool admin',
    },
  },
  collections: [
    SurveyVersions,
    SurveySections,
    SurveyQuestions,
    Responses,
    Answers,
    Scores,
    Users,
    SignupCodes,
    WithdrawalRequests,
    AuditLog,
    Media,
  ],
  globals: [ScoringSettings, ResultsContent],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL || '',
    },
    // Schema changes go through committed migrations, never dev "push".
    push: false,
    migrationDir: path.resolve(dirname, 'migrations'),
    prodMigrations: migrations,
  }),
  sharp,
  plugins: [
    s3Storage({
      enabled: s3Configured,
      collections: { media: true },
      bucket: process.env.S3_BUCKET || '',
      config: {
        endpoint: process.env.S3_ENDPOINT,
        region: process.env.S3_REGION || 'us-east-1',
        forcePathStyle: true, // required for MinIO
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY || '',
          secretAccessKey: process.env.S3_SECRET_KEY || '',
        },
      },
    }),
  ],
})
