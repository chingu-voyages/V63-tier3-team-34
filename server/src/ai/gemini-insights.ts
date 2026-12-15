import { GoogleGenAI } from '@google/genai'
import { config } from '../config.js'

export interface EventInsight {
  title: string
  observation: string
  recommendation: string
  priority: 'high' | 'medium' | 'low'
}

export interface EventInsights {
  summary: string
  insights: EventInsight[]
}

const TIMEOUT_MS = 45_000

const ai = config.ai.geminiApiKey ? new GoogleGenAI({ apiKey: config.ai.geminiApiKey }) : null

export const geminiInsightsConfigured = Boolean(ai)

export async function generateEventInsights(eventData: unknown): Promise<EventInsights> {
  if (!ai) {
    throw new Error('Gemini is not configured: GEMINI_API_KEY is missing')
  }

  let response

  try {
    response = await Promise.race([
      ai.models.generateContent({
        model: config.ai.geminiModel,
        contents: `
Analyze the following event metrics for the event organizer.

Only use the supplied data. Do not invent statistics or assume missing
values are zero.

Identify meaningful patterns and provide practical recommendations.
Focus on registrations, attendance, financial performance, and
promotional sources.

Return:
- One concise overall summary.
- Between 2 and 5 useful insights.
- Each insight must include a title, observation, recommendation,
  and priority (high, medium, or low).

Event data:
${JSON.stringify(eventData)}
      `,
        config: {
          responseMimeType: 'application/json',
          responseJsonSchema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              insights: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    observation: { type: 'string' },
                    recommendation: { type: 'string' },
                    priority: {
                      type: 'string',
                      enum: ['high', 'medium', 'low'],
                    },
                  },
                  required: ['title', 'observation', 'recommendation', 'priority'],
                },
              },
            },
            required: ['summary', 'insights'],
          },
        },
      }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Gemini request timed out')), TIMEOUT_MS)
      }),
    ])
  } catch (error) {
    console.error('Gemini API error:', error)

    const message = error instanceof Error ? error.message : ''

    if (
      message.includes('503') ||
      message.includes('UNAVAILABLE') ||
      message.includes('high demand')
    ) {
      throw new Error(
        'AI insights are temporarily unavailable due to high demand. Please try again in a few moments.',
        { cause: error },
      )
    }

    if (message.includes('timed out')) {
      throw new Error('Generating insights is taking longer than expected. Please try again.', {
        cause: error,
      })
    }

    throw new Error('We couldn’t generate your event insights. Please try again later.', {
      cause: error,
    })
  }

  const text = response.text

  if (!text) {
    throw new Error('Gemini returned an empty response')
  }

  let result: unknown

  try {
    result = JSON.parse(text)
  } catch {
    throw new Error('Gemini returned invalid JSON')
  }

  if (
    typeof result !== 'object' ||
    result === null ||
    !('summary' in result) ||
    typeof result.summary !== 'string' ||
    !('insights' in result) ||
    !Array.isArray(result.insights)
  ) {
    throw new Error('Gemini returned an invalid insights structure')
  }

  for (const insight of result.insights) {
    if (
      typeof insight !== 'object' ||
      insight === null ||
      !('title' in insight) ||
      typeof insight.title !== 'string' ||
      !('observation' in insight) ||
      typeof insight.observation !== 'string' ||
      !('recommendation' in insight) ||
      typeof insight.recommendation !== 'string' ||
      !('priority' in insight) ||
      !['high', 'medium', 'low'].includes(String(insight.priority))
    ) {
      throw new Error('Gemini returned an invalid insight')
    }
  }

  return result as EventInsights
}
