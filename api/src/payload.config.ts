// storage-adapter-import-placeholder
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { Users } from './collections/Users'
import { QuestionnairesMedia } from './collections/QuestionnairesMedia'
import { GeneralMedia } from './collections/GeneralMedia'
import { UserOnBoarding } from './collections/UserOnBoarding'
import { UserProfiles } from './collections/UserProfiles'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { About } from './collections/About'
import { HelpCenter } from './collections/HelpCenter'
import { LegalDocument } from './collections/LegalDocument'
import { Feedback } from './collections/Feedback'
import { Gamification } from './collections/Gamification'
import { Levels, Units, Tasks, Lessons } from './collections/LearningPath'
import { allowedOrigins } from './utils/corsHandler/corsHandler'
import { SubscriptionPlans } from './collections/Payments/SubscriptionPlans'
import { DatePackages } from './collections/Payments/DatePackages'
import { UserSubscriptions } from './collections/Payments/UserSubscriptions'
import { DateTransactions } from './collections/Payments/DateTransactions'
import { WebhookLogs } from './collections/Payments/WebhookLogs'
import { paymentEndpoints } from './endpoints/payments'
import { sendEmailTask } from './jobs/tasks/sendEmailTask'
import { renewTapSubscriptionsTask } from './jobs/tasks/renewTapSubscriptionsTask'
import { EMAIL_QUEUE } from './lib/email/queueEmail'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    // Add your own logo and icon here
    components: {
      // afterLogin: ['./components/PoweredByComponent'],
      beforeNavLinks: ['./components/DashboardNavLink'],
      // logout: {
      //   Button: './components/PoweredByAfterLogoutComponent',
      // },
      graphics: {
        Icon: '/graphics/Icon/index.tsx#Icon',
        Logo: '/graphics/Logo/index.tsx#Logo',
      },
      views: {
        reports: {
          Component: '/views/Reports/index.tsx#ReportsView',
          path: '/reports',
        },
      },
    },
    // Add your own meta data here
    meta: {
      description: 'nakhlah Admin Panel',
      icons: [
        {
          rel: 'icon',
          type: 'image/x-icon',
          url: '/assets/favicon.ico',
        },
      ],
      titleSuffix: 'Nakhlah - Language Learning Platform',
    },
  },
  collections: [
    // 👤 Users
    Users,
    UserProfiles,
    // 🖼️ Media
    GeneralMedia,
    QuestionnairesMedia,
    // 📚 Learning Content (NEW — replaces Questionnaires global)
    Levels,
    Units,
    Tasks,
    Lessons,
    // 💬 Feedback
    Feedback,
    // 💳 Payments
    SubscriptionPlans,
    DatePackages,
    UserSubscriptions,
    DateTransactions,
    WebhookLogs,
  ],
  endpoints: paymentEndpoints,
  jobs: {
    tasks: [sendEmailTask, renewTapSubscriptionsTask],
    // Runs inside the long-running Next.js server (Docker/dedicated host).
    // If this app is ever moved to a serverless platform, remove autoRun and
    // hit GET /api/payload-jobs/run?queue=emails (and ?queue=tap-renewals)
    // from an external cron instead.
    autoRun: [
      {
        cron: '* * * * *',
        queue: EMAIL_QUEUE,
        disableScheduling: true,
      },
      // Tap subscription renewals: `renewTapSubscriptionsTask.schedule`
      // queues a job into `tap-renewals` once daily; this entry both
      // schedules (disableScheduling defaults to false) and runs it.
      {
        cron: '*/15 * * * *',
        queue: 'tap-renewals',
      },
    ],
    // Keep completed jobs as a delivery audit trail for payment emails.
    deleteJobOnComplete: false,
  },
  // Note: Questionnaires global kept temporarily for migration. Remove after migration.
  globals: [About, HelpCenter, LegalDocument, UserOnBoarding, Gamification],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  graphQL: {
    disable: true,
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URI || '',
      max: 20,
      min: 5,
      idleTimeoutMillis: 60000,
      connectionTimeoutMillis: 30000,
    },
    idType: 'uuid',
    migrationDir: path.resolve(dirname, 'migrations'),
  }),
  sharp,
  email: nodemailerAdapter({
    defaultFromAddress: process.env.SMTP_USER || 'info@nakhlah.com',
    defaultFromName: process.env.FROM_NAME || 'Nakhlah',
    // Nodemailer transportOptions
    transportOptions: {
      host: process.env.SMTP_HOST || 'smtp.ethereal.email',
      port: process.env.SMTP_PORT || 587,
      auth: {
        user: process.env.SMTP_USER || 'kathlyn.beier77@ethereal.email',
        pass: process.env.SMTP_PASS || 'ask15M92beKzaGGpzj',
      },
    },
  }),
  plugins: [
    // storage-adapter-placeholder
  ],
  cors: allowedOrigins,
  // If you are protecting resources behind user authentication,
  // This will allow cookies to be sent between the two domains
  csrf: allowedOrigins,
  // Rate limiting to prevent API abuse
  // rateLimit: {
  //   max: 500, // 500 requests per window
  //   window: 60000, // 1 minute window
  //   trustProxy: true,
  // },
  upload: {
    limits: {
      fileSize: 1000000, // 1MB, written in bytes
    },
  },
  // This changes the prefix from the default "payload-"
  cookiePrefix: 'nakhlah',
})
