import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InvitationTemplateState } from '@/lib/emailTemplates'
import EmailTemplates from './EmailTemplates'

const defaults = {
  subject: "You're invited, {{name}}!",
  body: 'Hi {{name}},\n\nJoin me!',
}

const url = '/api/email-templates/invitation'

/** The server, with the host's template if they have one. Previews put {{name}} = Alex. */
function stubServer(template: InvitationTemplateState['template'] = null) {
  let current = template
  const fetchMock = vi.fn(async (requestUrl: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const state = (): InvitationTemplateState => ({
      template: current,
      default: defaults,
      placeholders: ['name', 'event', 'date'],
    })
    if (requestUrl === url && method === 'GET') return Response.json(state())
    if (requestUrl === url && method === 'PUT') {
      const { subject, body } = JSON.parse(init!.body as string) as {
        subject: string
        body: string
      }
      current = { subject: subject.trim(), body: body.trim(), updatedAt: '2026-12-10T00:00:00Z' }
      return Response.json(state())
    }
    if (requestUrl === url && method === 'DELETE') {
      current = null
      return new Response(null, { status: 204 })
    }
    if (requestUrl === `${url}/preview`) {
      const { subject, body } = JSON.parse(init!.body as string) as {
        subject: string
        body: string
      }
      if (body.includes('{{venue}}')) {
        return Response.json(
          {
            error: 'Validation failed',
            details: [
              'body: {{venue}} is not a placeholder. You can use {{name}}, {{event}}, {{date}}',
            ],
          },
          { status: 400 },
        )
      }
      const fill = (text: string) => text.replaceAll('{{name}}', 'Alex')
      return Response.json({ subject: fill(subject), html: `<p>${fill(body)}</p>`, text: '' })
    }
    if (requestUrl === '/api/uploads' && method === 'POST') {
      return Response.json({ url: 'https://cdn.example.com/events/venue.png' }, { status: 201 })
    }
    return new Response(null, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const subjectInput = () => screen.getByLabelText('Subject') as HTMLInputElement
const bodyInput = () => screen.getByLabelText(/^Message/) as HTMLTextAreaElement
const previewSubject = () => screen.getByTestId('preview-subject').textContent

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('EmailTemplates', () => {
  it('starts from the default template while the host has none, and previews it', async () => {
    stubServer()
    render(<EmailTemplates />)

    expect(await screen.findByText('Standard email')).toBeTruthy()
    expect(subjectInput().value).toBe(defaults.subject)
    expect(bodyInput().value).toBe(defaults.body)
    await waitFor(() => expect(previewSubject()).toBe("You're invited, Alex!"))
    const frame = screen.getByTitle('Email preview') as HTMLIFrameElement
    // No scripts; links open in a new tab.
    expect(frame.getAttribute('sandbox')).toBe('allow-popups allow-popups-to-escape-sandbox')
    expect(frame.getAttribute('srcdoc')).toContain('<base target="_blank">')
    expect(frame.getAttribute('srcdoc')).toContain('Hi Alex,')
    // Saving the default as it is makes it the host's own.
    expect(screen.getByRole('button', { name: 'Save template' })).toHaveProperty('disabled', false)
  })

  it('saves what the host wrote, and shows that it is theirs', async () => {
    const fetchMock = stubServer()
    render(<EmailTemplates />)
    await screen.findByText('Standard email')

    fireEvent.change(subjectInput(), { target: { value: 'Come along, {{name}}!' } })
    fireEvent.change(bodyInput(), { target: { value: 'Dear {{name}},\n\nBring snacks.  ' } })
    await waitFor(() => expect(previewSubject()).toBe('Come along, Alex!'))

    fireEvent.click(screen.getByRole('button', { name: 'Save template' }))
    expect(await screen.findByText(/Saved\. Your next invitations/)).toBeTruthy()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!
    expect(JSON.parse(put[1]!.body as string)).toEqual({
      subject: 'Come along, {{name}}!',
      body: 'Dear {{name}},\n\nBring snacks.  ',
    })
    expect(screen.getByText('Your template')).toBeTruthy()
    // As the server keeps it, and nothing left to save.
    expect(bodyInput().value).toBe('Dear {{name}},\n\nBring snacks.')
    expect(screen.getByRole('button', { name: 'Save changes' })).toHaveProperty('disabled', true)
  })

  it('inserts {{name}} where the cursor is', async () => {
    stubServer()
    render(<EmailTemplates />)
    await screen.findByText('Standard email')

    fireEvent.change(bodyInput(), { target: { value: 'Hi , welcome' } })
    bodyInput().setSelectionRange(3, 3)
    fireEvent.click(screen.getByRole('button', { name: 'Insert {{name}}' }))
    expect(bodyInput().value).toBe('Hi {{name}}, welcome')
  })

  it('wraps the selected words in Markdown', async () => {
    stubServer()
    render(<EmailTemplates />)
    await screen.findByText('Standard email')

    fireEvent.change(bodyInput(), { target: { value: 'Bring snacks' } })
    bodyInput().setSelectionRange(6, 12)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(bodyInput().value).toBe('Bring **snacks**')
  })

  it('uploads an image and puts it in the message on a line of its own', async () => {
    const fetchMock = stubServer()
    render(<EmailTemplates />)
    await screen.findByText('Standard email')

    fireEvent.change(bodyInput(), { target: { value: 'Hi!\nSee you there.' } })
    bodyInput().setSelectionRange(3, 3)
    const file = new File(['png'], 'our venue.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('template-image-input'), { target: { files: [file] } })

    await waitFor(() =>
      expect(bodyInput().value).toBe(
        'Hi!\n\n![our venue](https://cdn.example.com/events/venue.png)\nSee you there.',
      ),
    )
    const upload = fetchMock.mock.calls.find(([requestUrl]) => requestUrl === '/api/uploads')!
    expect(upload[1]!.body).toBe(file)
  })

  it('refuses a file that is not an image, without uploading it', async () => {
    const fetchMock = stubServer()
    render(<EmailTemplates />)
    await screen.findByText('Standard email')

    const file = new File(['%PDF'], 'menu.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByTestId('template-image-input'), { target: { files: [file] } })
    expect(await screen.findByText('Choose a JPEG, PNG, WebP or AVIF image.')).toBeTruthy()
    expect(fetchMock.mock.calls.some(([requestUrl]) => requestUrl === '/api/uploads')).toBe(false)
  })

  it('shows what the server finds wrong in the template', async () => {
    stubServer()
    render(<EmailTemplates />)
    await screen.findByText('Standard email')

    fireEvent.change(bodyInput(), { target: { value: 'See you at {{venue}}' } })
    expect(
      await screen.findByText(
        'body: {{venue}} is not a placeholder. You can use {{name}}, {{event}}, {{date}}',
      ),
    ).toBeTruthy()
  })

  it('goes back to the standard email when the host resets', async () => {
    const fetchMock = stubServer({
      subject: 'Mine',
      body: 'My words',
      updatedAt: '2026-12-01T00:00:00Z',
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<EmailTemplates />)
    await screen.findByText('Your template')
    expect(bodyInput().value).toBe('My words')

    fireEvent.click(screen.getByRole('button', { name: 'Use the standard email' }))
    expect(await screen.findByText('Standard email')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith(url, { method: 'DELETE' })
    expect(bodyInput().value).toBe(defaults.body)
  })

  it('offers to try again when the template cannot be loaded', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    render(<EmailTemplates />)
    expect(await screen.findByText('Could not load your email template')).toBeTruthy()

    stubServer()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Standard email')).toBeTruthy()
  })
})
