import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { userIsAdmin } from './access'
import { AuditLog } from './collections/AuditLog'
import { Chunks } from './collections/library/Chunks'
import { Documents } from './collections/library/Documents'
import { Media } from './collections/Media'
import { SignupCodes } from './collections/SignupCodes'
import { Users } from './collections/Users'
import { Answers } from './collections/survey/Answers'
import { Reports } from './collections/survey/Reports'
import { Responses } from './collections/survey/Responses'
import { Scores } from './collections/survey/Scores'
import { SurveyQuestions } from './collections/survey/SurveyQuestions'
import { SurveySections } from './collections/survey/SurveySections'
import { SurveyVersions } from './collections/survey/SurveyVersions'
import { WithdrawalRequests } from './collections/WithdrawalRequests'
import { ResultsContent } from './globals/ResultsContent'
import { ScoringSettings } from './globals/ScoringSettings'
import { WithdrawalSettings } from './globals/WithdrawalSettings'
import { generateReportTask } from './jobs/generateReport'
import { ingestDocumentTask } from './jobs/ingestDocument'
import { adminTranslations, polishCollections, polishGlobals } from './lib/admin/polish'
import { REPORT_QUEUE } from './lib/feedback/store'
import { LIBRARY_PREFIX } from './lib/library/files'
import { LIBRARY_QUEUE } from './lib/library/queue'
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
      // Without these, Payload uses its own favicon in the admin. Next serves app/icon.png and
      // app/apple-icon.png at these paths (the participant site picks them up by itself).
      icons: [
        { rel: 'icon', type: 'image/png', url: '/icon.png' },
        { rel: 'apple-touch-icon', type: 'image/png', url: '/apple-icon.png' },
      ],
    },
    // The mockups are light-only; the TIDE palette isn't tuned for dark mode.
    theme: 'light',
    // Short dates in lists and document headers ("Dec 7, 2026, 8:09 PM"), as in the mockups.
    dateFormat: 'MMM d, yyyy, h:mm a',
    components: {
      providers: ['/components/admin/AdminFonts#AdminFonts'],
      beforeNavLinks: [
        '/components/admin/Brand#NavBrand',
        // Sidebar B from the design canvas: Dashboard, then the Pilot and Content groups.
        '/components/admin/NavMenu#NavMenu',
      ],
      // "Signed in as … / Log out" at the bottom of the sidebar, in place of Payload's icon.
      logout: { Button: '/components/admin/NavFooter#NavFooter' },
      afterLogin: ['/components/admin/Brand#LoginNote'],
      graphics: {
        Logo: '/components/admin/Brand#Logo',
        Icon: '/components/admin/Brand#Icon',
      },
      views: {
        dashboard: { Component: '/components/admin/Dashboard#Dashboard' },
        bulkAccounts: {
          Component: '/components/admin/BulkAccountsView#BulkAccountsView',
          path: '/accounts/bulk',
          meta: { title: 'Create accounts in bulk' },
        },
        settings: {
          Component: '/components/admin/SettingsView#SettingsView',
          path: '/settings',
          exact: true,
          meta: { title: 'Settings' },
        },
        dataTables: {
          Component: '/components/admin/DataTablesView#DataTablesView',
          path: '/data',
          meta: { title: 'Data tables' },
        },
        surveyEditor: {
          Component: '/components/admin/survey/SurveyEditorView#SurveyEditorView',
          path: '/survey',
          exact: true,
          meta: { title: 'Survey editor' },
        },
        surveyEditorVersion: {
          Component: '/components/admin/survey/SurveyEditorView#SurveyEditorView',
          path: '/survey/:id',
          exact: true,
          meta: { title: 'Survey editor' },
        },
        signupCodePresent: {
          Component: '/components/admin/SignupCodePresent#SignupCodePresent',
          path: '/signup-codes/:id/present',
          meta: { title: 'Signup code on screen' },
        },
        libraryImport: {
          Component: '/components/admin/LibraryImportView#LibraryImportView',
          path: '/library/import',
          meta: { title: 'Import library spreadsheet' },
        },
      },
    },
  },
  // Order sets the admin sidebar: Pilot, Survey, Library, System. The "Data tables" group
  // (Chunks onwards) is hidden in the sidebar and listed on /admin/data instead.
  collections: polishCollections([
    Responses,
    Users,
    SignupCodes,
    WithdrawalRequests,
    SurveyVersions,
    SurveySections,
    SurveyQuestions,
    Documents,
    AuditLog,
    Chunks,
    Scores,
    Reports,
    Answers,
    Media,
  ]),
  globals: polishGlobals([ScoringSettings, ResultsContent, WithdrawalSettings]),
  i18n: { translations: adminTranslations },
  jobs: {
    tasks: [ingestDocumentTask, generateReportTask],
    // Jobs run in the app server. Feedback reports: checked every 5 seconds (submitting also
    // starts one straight away). Library documents: a couple at a time every 10 seconds; set
    // LIBRARY_AUTORUN=false to leave them to `pnpm library:work`. JOBS_AUTORUN=false stops both.
    autoRun: [
      { cron: '*/5 * * * * *', queue: REPORT_QUEUE, limit: 2 },
      ...(process.env.LIBRARY_AUTORUN !== 'false'
        ? [{ cron: '*/10 * * * * *', queue: LIBRARY_QUEUE, limit: 2 }]
        : []),
    ],
    shouldAutoRun: () => process.env.JOBS_AUTORUN !== 'false',
    deleteJobOnComplete: true,
    access: {
      queue: ({ req }) => userIsAdmin(req.user as never),
      run: ({ req }) => userIsAdmin(req.user as never),
      cancel: ({ req }) => userIsAdmin(req.user as never),
    },
  },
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
      // Add the plugin's columns (prefix, _objectKey) even without S3, so the database schema
      // and migrations are the same in every environment.
      alwaysInsertFields: true,
      collections: { media: true, documents: { prefix: LIBRARY_PREFIX } },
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
