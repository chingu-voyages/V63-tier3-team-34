import { config } from '../config.js'
import type { Mailer } from './mailer.js'
import { createResendMailer } from './resend-mailer.js'

/**
 * False when the server has nothing to send email with (no RESEND_API_KEY or no MAIL_FROM).
 * Callers check this first and do without the email: see services/invitations-service.ts.
 */
export const mailConfigured = Boolean(config.mail.resendApiKey && config.mail.from)

export const mailer: Mailer = mailConfigured
  ? createResendMailer(config.mail.resendApiKey, config.mail.from)
  : {
      send: () => Promise.reject(new Error('Email is not set up: RESEND_API_KEY and MAIL_FROM')),
    }
