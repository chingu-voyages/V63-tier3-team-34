import {
  eventInsightsPrompt,
  parseEventInsights,
  type EventInsights,
} from '../ai/event-insights.js'
import { aiConfigured, writer } from '../ai/index.js'
import { HttpError } from '../errors/http-error.js'
import { getEventInsightsData } from './event-insights-data-service.js'

/**
 * How many times one host can ask for insights in an hour. Each one costs money, more than a
 * message of an email template does (services/email-templates-service.ts): the whole event
 * goes to the model.
 */
export const MAX_AI_INSIGHTS_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000
// When each host asked, in the last hour. Kept in memory, like the limit of the AI messages.
const insightTimes = new Map<string, number[]>()

/** For tests: nobody has asked for anything yet. */
export const forgetAiInsights = (): void => insightTimes.clear()

// A summary and five insights with room to spare. An answer that is cut off is not JSON.
const MAX_ANSWER_TOKENS = 2000

/**
 * Has the AI say how one of the host's events is doing and what to do about it. The model
 * gets everything the server knows about the event (services/event-insights-data-service.ts),
 * but no names, email addresses or phone numbers. Nothing is saved.
 */
export async function createEventInsights(eventId: string, hostId: string): Promise<EventInsights> {
  if (!aiConfigured) throw new HttpError(503, 'This server is not set up for AI insights')

  // Before the limit: asking about an event that is not theirs is refused, and does not count.
  const data = await getEventInsightsData(eventId, hostId)

  const now = Date.now()
  const recent = (insightTimes.get(hostId) ?? []).filter((time) => now - time < HOUR_MS)
  if (recent.length >= MAX_AI_INSIGHTS_PER_HOUR) {
    throw new HttpError(
      429,
      `You have reached the limit of ${MAX_AI_INSIGHTS_PER_HOUR} AI insights in an hour. Try again later`,
    )
  }
  insightTimes.set(hostId, [...recent, now])

  let answer: string
  try {
    answer = await writer.write(eventInsightsPrompt(data), {
      json: true,
      maxTokens: MAX_ANSWER_TOKENS,
    })
  } catch (err) {
    console.error('Could not have the AI analyze an event', err)
    throw new HttpError(502, 'The AI could not analyze this event. Try again later')
  }

  const insights = parseEventInsights(answer)
  if (!insights) {
    console.error('The AI answered with something other than insights', answer.slice(0, 500))
    throw new HttpError(502, 'The AI gave an answer that could not be read. Try again')
  }
  return insights
}
