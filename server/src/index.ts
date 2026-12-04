import { app } from './app.js'
import { config } from './config.js'
import { runMigrations } from './db/migrate.js'
import { seedUsersWithoutEvents } from './db/seed.js'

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

app.listen(config.port, () => {
  console.log(`Server listening on http://localhost:${config.port} (${config.nodeEnv})`)
})
