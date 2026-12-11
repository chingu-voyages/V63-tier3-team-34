import type { TextWriter } from './text-writer.js'

const CHAT_URL = 'https://api.deepseek.com/chat/completions'
// A model takes its time, and the host is looking at a spinner meanwhile.
const TIMEOUT_MS = 45_000
// Room for a long invitation; the message of a template is at most 5000 characters.
const MAX_TOKENS = 1500

/**
 * Writes text with DeepSeek (https://api-docs.deepseek.com), whose chat endpoint has the shape
 * of OpenAI's: a list of messages in, `choices[0].message.content` out.
 */
export function createDeepSeekWriter(apiKey: string, model: string): TextWriter {
  return {
    async write(messages) {
      const response = await fetch(CHAT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model, messages, max_tokens: MAX_TOKENS, stream: false }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      const body = (await response.json().catch(() => null)) as {
        choices?: { message?: { content?: unknown } }[]
        error?: { message?: unknown }
      } | null

      if (!response.ok) {
        const reason =
          typeof body?.error?.message === 'string' ? body.error.message : 'no reason given'
        throw new Error(`DeepSeek refused the request (${response.status}): ${reason}`)
      }
      const content = body?.choices?.[0]?.message?.content
      if (typeof content !== 'string') throw new Error('DeepSeek answered without a message')
      return content
    },
  }
}
