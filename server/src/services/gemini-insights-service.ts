import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import { config } from '../config.js'
import { HttpError } from '../errors/http-error.js'

// Validate the structure Gemini must return.
const insightsSchema = z.object({
  summary: z.string().min(1),
  observations: z.array(z.string()).min(1).max(5),
  recommendations: z.array(z.string()).min(1).max(5),
})

export type EventInsights = z.infer<typeof insightsSchema>

const responseJsonSchema = {
  type: 'OBJECT',
  properties: {
    summary: {
      type: 'STRING',
      description: 'A concise overview of the event performance.',
    },
    observations: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Evidence-based observations about the event metrics.',
    },
    recommendations: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Practical recommendations based on the supplied metrics.',
    },
  },
  required: ['summary', 'observations', 'recommendations'],
  propertyOrdering: ['summary', 'observations', 'recommendations'],
}

export async function generateEventInsights(eventData: unknown): Promise<EventInsights> {
  if (!config.ai.geminiApiKey) {
    throw new HttpError(503, 'AI insights are not currently configured')
  }

  const ai = new GoogleGenAI({
    apiKey: config.ai.geminiApiKey,
  })

  const prompt = `
You are an event analytics assistant helping event organizers understand
their event performance.

Analyze the following event metrics and return useful, specific insights.

Rules:
- Base every observation and recommendation on the supplied data.
- Do not invent missing values or assume missing values are zero.
- If a metric is null, explain that the information is unavailable when relevant.
- Distinguish registrations from accepted invitations and attendance.
- Do not claim that a promotional source caused attendance.
- Keep recommendations practical and relevant to event organizers.
- Use clear, professional, friendly language.
- Do not include personal information.

Event metrics:
${JSON.stringify(eventData, null, 2)}
`

  try {
    const response = await ai.models.generateContent({
      model: config.ai.geminiModel,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema,
        temperature: 0.3,
        maxOutputTokens: 1000,
      },
    })

    if (!response.text) {
      throw new Error('Gemini returned an empty response')
    }

    const parsed = JSON.parse(response.text)
    const validated = insightsSchema.safeParse(parsed)

    if (!validated.success) {
      throw new Error('Gemini returned an unexpected response format')
    }

    return validated.data
  } catch (error) {
    // Keep server-side details in the logs, not in the API response.
    console.error('Gemini event insights error:', error)

    throw new HttpError(502, 'Unable to generate event insights')
  }
}
