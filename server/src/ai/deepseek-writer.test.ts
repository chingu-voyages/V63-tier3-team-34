import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDeepSeekWriter } from './deepseek-writer.js'

const writer = createDeepSeekWriter('sk-test-key', 'deepseek-chat')
const messages = [
  { role: 'system' as const, content: 'You write invitations.' },
  { role: 'user' as const, content: 'A warm one, please.' },
]

function stubFetch(response: Response) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the DeepSeek writer', () => {
  it('sends the conversation and returns what the model wrote', async () => {
    const fetchMock = stubFetch(
      Response.json({ choices: [{ message: { role: 'assistant', content: 'Hi {{name}}!' } }] }),
    )
    expect(await writer.write(messages)).toBe('Hi {{name}}!')

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.deepseek.com/chat/completions')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer sk-test-key',
      'Content-Type': 'application/json',
    })
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'deepseek-chat',
      messages,
      max_tokens: 1500,
      stream: false,
    })
  })

  it('asks for a JSON object, and a longer answer, when told to', async () => {
    const fetchMock = stubFetch(
      Response.json({ choices: [{ message: { role: 'assistant', content: '{"ok":true}' } }] }),
    )
    expect(await writer.write(messages, { json: true, maxTokens: 2000 })).toBe('{"ok":true}')

    const [, init] = fetchMock.mock.calls[0]!
    expect(JSON.parse(init.body as string)).toMatchObject({
      max_tokens: 2000,
      response_format: { type: 'json_object' },
    })
  })

  it('rejects with the reason DeepSeek gives', async () => {
    stubFetch(Response.json({ error: { message: 'Insufficient Balance' } }, { status: 402 }))
    await expect(writer.write(messages)).rejects.toThrow(
      'DeepSeek refused the request (402): Insufficient Balance',
    )
  })

  it('rejects when the answer has no message', async () => {
    stubFetch(Response.json({ choices: [] }))
    await expect(writer.write(messages)).rejects.toThrow('DeepSeek answered without a message')
  })
})
