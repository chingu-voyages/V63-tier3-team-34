import { MAX_MESSAGES_PER_SEND, type Mailer } from './mailer.js'

const BATCH_URL = 'https://api.resend.com/emails/batch'
const TIMEOUT_MS = 15_000

/**
 * Sends email through Resend (https://resend.com) with its batch endpoint: one request for up
 * to 100 messages, which Resend accepts or refuses as a whole.
 *
 * `from` is an address on a domain that is verified in the Resend account, e.g.
 * `invites@example.com`. Until a domain is verified Resend only delivers to the account's owner.
 */
export function createResendMailer(apiKey: string, from: string): Mailer {
  return {
    async send(messages) {
      if (messages.length === 0) return
      if (messages.length > MAX_MESSAGES_PER_SEND) {
        throw new Error(`Cannot send more than ${MAX_MESSAGES_PER_SEND} emails at once`)
      }

      const response = await fetch(BATCH_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          // Resend refuses requests that do not say who is calling.
          'User-Agent': 'events-server',
        },
        body: JSON.stringify(messages.map((message) => ({ from, ...message }))),
        // The host is waiting for the answer to their invite.
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (response.ok) return

      const body = (await response.json().catch(() => null)) as { message?: unknown } | null
      const reason = typeof body?.message === 'string' ? body.message : 'no reason given'
      throw new Error(`Resend refused the emails (${response.status}): ${reason}`)
    },
  }
}
