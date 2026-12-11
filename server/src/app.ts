import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { config } from './config.js'
import { errorHandler, notFound } from './middleware/error-handler.js'
import { authRouter } from './routes/auth.js'
import { emailTemplatesRouter } from './routes/email-templates.js'
import { eventsRouter } from './routes/events.js'
import { healthRouter } from './routes/health.js'
import { eventInvitationsRouter, invitationsRouter } from './routes/invitations.js'
import { uploadsRouter } from './routes/uploads.js'
import { DISK_IMAGES_PATH, imagesOnDisk } from './storage/index.js'

export const app = express()

app.use(cors({ origin: config.clientOrigin }))
app.use(express.json())
app.use(cookieParser())

app.get('/api', (_req, res) => {
  res.json({ message: 'API is running', health: '/api/health' })
})

app.use('/api/health', healthRouter)
app.use('/api/auth', authRouter)
app.use('/api/email-templates', emailTemplatesRouter)
app.use('/api/events/:id/invitations', eventInvitationsRouter)
app.use('/api/events', eventsRouter)
app.use('/api/invitations', invitationsRouter)
app.use('/api/uploads', uploadsRouter)

// Without a bucket the uploaded images are files on this machine, and this is what serves them.
if (imagesOnDisk) {
  app.use(
    DISK_IMAGES_PATH,
    express.static(config.uploadsDir, {
      index: false,
      // A file name is never reused for another image.
      immutable: true,
      maxAge: '1y',
      setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
    }),
  )
}

app.use(notFound)
app.use(errorHandler)
