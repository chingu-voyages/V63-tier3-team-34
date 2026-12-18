import { config } from '../config.js'
import { createDeepSeekWriter } from './deepseek-writer.js'
import type { TextWriter } from './text-writer.js'

/**
 * False when the server has no language model to ask (no DEEPSEEK_API_KEY). Callers check this
 * first: see services/email-templates-service.ts and services/event-insights-service.ts.
 */
export const aiConfigured = Boolean(config.ai.deepseekApiKey)

export const writer: TextWriter = aiConfigured
  ? createDeepSeekWriter(config.ai.deepseekApiKey, config.ai.deepseekModel)
  : {
      write: () => Promise.reject(new Error('AI is not set up: DEEPSEEK_API_KEY')),
    }
