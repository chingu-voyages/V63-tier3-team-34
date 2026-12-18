import { describe, expect, it } from 'vitest'
import { eventInsightsPrompt, MAX_INSIGHTS, parseEventInsights } from './event-insights.js'

const insight = {
  title: 'Guests are slow to answer',
  observation: '12 of 20 guests have not answered.',
  recommendation: 'Send a reminder this week.',
  priority: 'high',
}
const answer = { summary: 'The event is half full.', insights: [insight] }

describe('eventInsightsPrompt', () => {
  it('gives the model the rules, then the whole of the data as JSON', () => {
    const data = {
      event: { title: 'Kickoff', description: 'Drinks & a talk' },
      guests: { total: 3 },
    }
    const [system, user] = eventInsightsPrompt(data)
    expect(system!.role).toBe('system')
    // DeepSeek's JSON mode needs the word in the conversation, and the shape to answer in.
    expect(system!.content).toContain('JSON')
    expect(system!.content).toContain('"recommendation"')
    expect(user!.role).toBe('user')
    expect(user!.content).toContain(JSON.stringify(data))
  })
})

describe('parseEventInsights', () => {
  it('reads the answer that was asked for', () => {
    expect(parseEventInsights(JSON.stringify(answer))).toEqual(answer)
  })

  it('takes a code fence off, and reads a priority in any case', () => {
    const fenced =
      '```json\n' +
      JSON.stringify({ ...answer, insights: [{ ...insight, priority: ' High ' }] }) +
      '\n```'
    expect(parseEventInsights(fenced)).toEqual(answer)
  })

  it('keeps the first insights of too many', () => {
    const many = { ...answer, insights: Array.from({ length: MAX_INSIGHTS + 3 }, () => insight) }
    expect(parseEventInsights(JSON.stringify(many))!.insights).toHaveLength(MAX_INSIGHTS)
  })

  it.each([
    ['prose', 'Your event is doing well.'],
    ['JSON that was cut off', '{"summary": "The event is'],
    ['no summary', JSON.stringify({ insights: [insight] })],
    ['an empty summary', JSON.stringify({ ...answer, summary: ' ' })],
    ['insights that are not a list', JSON.stringify({ ...answer, insights: 'none' })],
    [
      'an insight without a recommendation',
      JSON.stringify({ ...answer, insights: [{ ...insight, recommendation: undefined }] }),
    ],
    [
      'a priority that does not exist',
      JSON.stringify({ ...answer, insights: [{ ...insight, priority: 'urgent' }] }),
    ],
  ])('refuses %s', (_what, text) => {
    expect(parseEventInsights(text)).toBeNull()
  })
})
