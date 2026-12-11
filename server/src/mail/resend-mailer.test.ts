import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MailMessage } from './mailer.js'
import { createResendMailer } from './resend-mailer.js'

const message = (to: string): MailMessage => ({
  to,
  subject: 'Ada Lovelace invited you to Kickoff',
  html: '<p>Hi</p>',
  text: 'Hi',
})

const mailer = createResendMailer('re_test_key', 'invites@example.com')

function stubFetch(response: Response) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the Resend mailer', () => {
  it('sends all messages in one request, each from the configured sender', async () => {
    const fetchMock = stubFetch(Response.json({ data: [{ id: '1' }, { id: '2' }] }))
    await mailer.send([message('grace@example.com'), message('alan@example.com')])

    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.resend.com/emails/batch')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer re_test_key',
      'Content-Type': 'application/json',
      'User-Agent': expect.any(String),
    })
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(init.body as string)).toEqual([
      { from: 'invites@example.com', ...message('grace@example.com') },
      { from: 'invites@example.com', ...message('alan@example.com') },
    ])
  })

  it('makes no request when there is nothing to send', async () => {
    const fetchMock = stubFetch(Response.json({ data: [] }))
    await mailer.send([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects with the reason Resend gives when it refuses the emails', async () => {
    stubFetch(
      Response.json(
        {
          statusCode: 403,
          name: 'validation_error',
          message: 'The example.com domain is not verified.',
        },
        { status: 403 },
      ),
    )
    await expect(mailer.send([message('grace@example.com')])).rejects.toThrow(
      'Resend refused the emails (403): The example.com domain is not verified.',
    )
  })

  it('rejects when the answer is an error that is not JSON', async () => {
    stubFetch(new Response('Bad gateway', { status: 502 }))
    await expect(mailer.send([message('grace@example.com')])).rejects.toThrow(
      'Resend refused the emails (502): no reason given',
    )
  })

  it('rejects when Resend cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    await expect(mailer.send([message('grace@example.com')])).rejects.toThrow('fetch failed')
  })

  it('refuses more messages than one request can carry', async () => {
    const fetchMock = stubFetch(Response.json({ data: [] }))
    const tooMany = Array.from({ length: 101 }, (_, i) => message(`guest${i}@example.com`))
    await expect(mailer.send(tooMany)).rejects.toThrow('Cannot send more than 100 emails at once')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
