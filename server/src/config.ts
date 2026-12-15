import 'dotenv/config'
import path from 'node:path'

const port = Number(process.env.PORT ?? 3000)
const nodeEnv = process.env.NODE_ENV ?? 'development'

export const config = {
  port: Number.isFinite(port) ? port : 3000,
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  nodeEnv,
  databaseUrl: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/app',
  // Gives users who have no events the sample events (db/seed.ts). On in development and off
  // everywhere else, unless SEED_SAMPLE_DATA says otherwise.
  seedSampleData: process.env.SEED_SAMPLE_DATA
    ? process.env.SEED_SAMPLE_DATA === 'true'
    : nodeEnv === 'development',
  // Where uploaded event images are kept (storage/index.ts): in this Google Cloud Storage bucket,
  // or, when no bucket is named, as files in `uploadsDir` on this machine.
  gcsBucket: process.env.GCS_BUCKET || '',
  uploadsDir: path.resolve(process.env.UPLOADS_DIR || 'uploads'),
  // Invitation emails go out through Resend (mail/index.ts). Without both values none is sent
  // and the guest's link is written to the server log instead.
  mail: {
    resendApiKey: process.env.RESEND_API_KEY ?? '',
    // The sender, an address on a domain that is verified in Resend: invites@example.com
    from: process.env.MAIL_FROM ?? '',
  },
  // The "write with AI" button of the email templates asks DeepSeek (ai/index.ts). Without a key
  // the button is not offered.
  ai: {
    deepseekApiKey: process.env.DEEPSEEK_API_KEY ?? '',
    deepseekModel: process.env.DEEPSEEK_MODEL || 'deepseek-chat',

    geminiApiKey: process.env.GEMINI_API_KEY ?? '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
  },
  // A provider with no client id/secret is switched off; the server still starts without them.
  oauth: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID ?? '',
      clientSecret: process.env.GITHUB_CLIENT_SECRET ?? '',
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    },
  },
} as const
