/** One email to one person. Both bodies are sent: mail programs show the one they prefer. */
export interface MailMessage {
  to: string
  subject: string
  html: string
  text: string
}

/** Something that delivers email. */
export interface Mailer {
  /**
   * Sends the messages, at most `MAX_MESSAGES_PER_SEND` of them. Rejects when they could not be
   * handed over, in which case none of them was sent.
   */
  send(messages: MailMessage[]): Promise<void>
}

export const MAX_MESSAGES_PER_SEND = 100
