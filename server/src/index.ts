import { app } from './app.js'
import { config } from './config.js'
import { runMigrations } from './db/migrate.js'
import { seedUsersWithoutEvents } from './db/seed.js'
import { mailConfigured } from './mail/index.js'

await runMigrations()

if (config.seedSampleData) {
  // Sample data is a convenience: the server still starts when it cannot be created.
  try {
    const users = await seedUsersWithoutEvents()
    if (users > 0) console.log(`Sample data: created the sample events for ${users} user(s)`)
  } catch (err) {
    console.error('Could not create the sample events', err)
  }
}

if (config.nodeEnv === 'production' && !config.gcsBucket) {
  console.warn(
    'GCS_BUCKET is not set: uploaded images are kept on the disk of this server and are lost when it is replaced.',
  )
}

if (config.nodeEnv === 'production' && !mailConfigured) {
  console.warn(
    'RESEND_API_KEY and MAIL_FROM are not both set: no invitation emails are sent, and the links of invited guests are written to this log instead.',
  )
}

app.listen(config.port, () => {
  console.log(`Server listening on http://localhost:${config.port} (${config.nodeEnv})`)
})
