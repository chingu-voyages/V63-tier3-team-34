import { generateEventInsights } from '../ai/gemini-insights.js'
import { getEventInsightsData } from './event-insights-data-service.js'

export async function createEventInsights(eventId: string, hostId: string) {
  const eventData = await getEventInsightsData(eventId, hostId)

  const insights = await generateEventInsights(eventData)

  return insights
}
