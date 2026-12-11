import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EmailTemplate, EmailTemplateList } from '@/lib/emailTemplates'
import EmailTemplates from './EmailTemplates'

const defaults = {
  subject: "{{name}}, you're invited to {{event}}",
  body: 'Hi {{name}},\n\nJoin me!',
}

const friends: EmailTemplate = {
  id: 'template-friends',
  name: 'Friends',
  subject: 'Come along, {{name}}!',
  body: 'Hey {{name}}, bring snacks.',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
}
const work: EmailTemplate = {
  ...friends,
  id: 'template-work',
  name: 'Work',
  subject: 'Invitation: {{event}}',
  body: 'Dear {{name}},\n\nPlease join us.',
}

const url = '/api/email-templates'

/** The server, with the templates the host has. Previews put Alex in for {{name}}. */
function stubServer(initial: EmailTemplate[] = [], maxTemplates = 20, aiEnabled = true) {
  let templates = [...initial]
  const fetchMock = vi.fn(async (requestUrl: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const input = () => JSON.parse(init!.body as string) as Record<string, string>
    const trimmed = () => Object.fromEntries(Object.entries(input()).map(([k, v]) => [k, v.trim()]))
    if (requestUrl === url && method === 'GET') {
      const list: EmailTemplateList = {
        templates,
        default: defaults,
        placeholders: ['name', 'event', 'date'],
        maxTemplates,
        aiEnabled,
      }
      return Response.json(list)
    }
    if (requestUrl === url && method === 'POST') {
      const created = { ...friends, ...trimmed(), id: `template-${templates.length + 1}` }
      templates = [...templates, created]
      return Response.json(created, { status: 201 })
    }
    if (requestUrl === `${url}/preview`) {
      const { subject, body } = input()
      if (body!.includes('{{venue}}')) {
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
      return Response.json({ subject: fill(subject!), html: `<p>${fill(body!)}</p>`, text: '' })
    }
    const id = requestUrl.startsWith(`${url}/`) ? requestUrl.slice(url.length + 1) : null
    const existing = templates.find((template) => template.id === id)
    if (existing && method === 'PATCH') {
      const updated = { ...existing, ...trimmed() }
      templates = templates.map((template) => (template.id === id ? updated : template))
      return Response.json(updated)
    }
    if (existing && method === 'DELETE') {
      templates = templates.filter((template) => template.id !== id)
      return new Response(null, { status: 204 })
    }
    if (requestUrl === `${url}/draft` && method === 'POST') {
      const { prompt } = input()
      if (prompt === 'fail') {
        return Response.json(
          { error: 'The AI could not write a message. Try again later' },
          { status: 502 },
        )
      }
      return Response.json({ body: `Hi {{name}},\n\nWritten for: ${prompt}` })
    }
    if (requestUrl === '/api/uploads' && method === 'POST') {
      return Response.json({ url: 'https://cdn.example.com/events/venue.png' }, { status: 201 })
    }
    return new Response(null, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const nameInput = () => screen.getByLabelText('Template name') as HTMLInputElement
const subjectInput = () => screen.getByLabelText('Subject') as HTMLInputElement
const bodyInput = () => screen.getByLabelText(/^Message/) as HTMLTextAreaElement
const previewSubject = () => screen.getByTestId('preview-subject').textContent
const requestOf = (fetchMock: ReturnType<typeof stubServer>, method: string) =>
  fetchMock.mock.calls.find(([, init]) => init?.method === method)!

/** The card of a template on the board: the button that covers it has the template's name. */
const card = (name: string) => screen.getByRole('button', { name })
const findCard = (name: string) => screen.findByRole('button', { name })
const backToBoard = () => fireEvent.click(screen.getByRole('button', { name: 'All templates' }))

/** Puts an empty card on the board of a host without templates, and opens it. */
async function openNewTemplate() {
  fireEvent.click(await screen.findByRole('button', { name: 'New template' }))
  fireEvent.click(card('Untitled template'))
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the board of email templates', () => {
  it('tells a host without templates how to start', async () => {
    stubServer()
    render(<EmailTemplates />)
    expect(await screen.findByText('No templates yet')).toBeTruthy()
    expect(screen.queryByLabelText('Template name')).toBeNull()
  })

  it('shows each template as a card with its email as a guest gets it', async () => {
    stubServer([friends, work])
    render(<EmailTemplates />)

    expect(await findCard('Friends')).toBeTruthy()
    expect(card('Work')).toBeTruthy()
    const frame = (await screen.findByTitle('Preview of Friends')) as HTMLIFrameElement
    expect(frame.getAttribute('srcdoc')).toBe('<p>Hey Alex, bring snacks.</p>')
    // Only to look at: no scripts, no links.
    expect(frame.getAttribute('sandbox')).toBe('')
    expect(screen.getByText('Come along, Alex!')).toBeTruthy()
    // The editor is behind the cards.
    expect(screen.queryByLabelText('Template name')).toBeNull()
  })

  it('puts an empty card on the board for a new template, which can be removed again', async () => {
    stubServer([friends])
    render(<EmailTemplates />)
    await findCard('Friends')

    fireEvent.click(screen.getByRole('button', { name: 'New template' }))
    expect(card('Untitled template')).toBeTruthy()
    expect(screen.getByText('Empty template')).toBeTruthy()
    // Still the board: the card is opened by clicking it.
    expect(screen.queryByLabelText('Template name')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Remove the empty template' }))
    expect(screen.queryByRole('button', { name: 'Untitled template' })).toBeNull()
    expect(card('Friends')).toBeTruthy()
  })

  it('offers no new template to a host who has as many as they can', async () => {
    stubServer([friends], 2)
    render(<EmailTemplates />)
    await findCard('Friends')
    const add = screen.getByRole('button', { name: 'New template' })
    expect(add).toHaveProperty('disabled', false)
    // The empty card counts.
    fireEvent.click(add)
    expect(add).toHaveProperty('disabled', true)
  })

  it('offers to try again when the templates cannot be loaded', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    render(<EmailTemplates />)
    expect(await screen.findByText('Could not load your email templates')).toBeTruthy()

    stubServer([friends])
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await findCard('Friends')).toBeTruthy()
  })
})

describe('the editor of a card', () => {
  it('opens an empty card on the default template, and previews it', async () => {
    stubServer()
    render(<EmailTemplates />)
    await openNewTemplate()

    expect(nameInput().value).toBe('')
    expect(subjectInput().value).toBe(defaults.subject)
    expect(bodyInput().value).toBe(defaults.body)
    await waitFor(() => expect(previewSubject()).toBe("Alex, you're invited to {{event}}"))
    const frame = screen.getByTitle('Email preview') as HTMLIFrameElement
    // No scripts; links open in a new tab.
    expect(frame.getAttribute('sandbox')).toBe('allow-popups allow-popups-to-escape-sandbox')
    expect(frame.getAttribute('srcdoc')).toContain('<base target="_blank">')
    expect(frame.getAttribute('srcdoc')).toContain('Hi Alex,')
    // It needs a name before it can be saved.
    expect(screen.getByRole('button', { name: 'Save template' })).toHaveProperty('disabled', true)
  })

  it('saves an empty card as a template, whose card then shows its email', async () => {
    const fetchMock = stubServer()
    render(<EmailTemplates />)
    await openNewTemplate()

    fireEvent.change(nameInput(), { target: { value: ' Family ' } })
    fireEvent.change(subjectInput(), { target: { value: 'Come along, {{name}}!' } })
    fireEvent.change(bodyInput(), { target: { value: 'Dear {{name}},\n\nBring snacks.  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save template' }))

    expect(
      await screen.findByText('“Family” is saved. Pick it when you invite guests.'),
    ).toBeTruthy()
    expect(JSON.parse(requestOf(fetchMock, 'POST')[1]!.body as string)).toEqual({
      name: ' Family ',
      subject: 'Come along, {{name}}!',
      body: 'Dear {{name}},\n\nBring snacks.  ',
    })
    // Still open, as the server keeps it, with nothing left to save.
    expect(bodyInput().value).toBe('Dear {{name}},\n\nBring snacks.')
    expect(screen.getByRole('button', { name: 'Save changes' })).toHaveProperty('disabled', true)

    backToBoard()
    expect(card('Family')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Untitled template' })).toBeNull()
    const frame = (await screen.findByTitle('Preview of Family')) as HTMLIFrameElement
    expect(frame.getAttribute('srcdoc')).toContain('Dear Alex,')
  })

  it('opens the template of the card that is clicked', async () => {
    stubServer([friends, work])
    render(<EmailTemplates />)

    fireEvent.click(await findCard('Work'))
    expect(nameInput().value).toBe('Work')
    expect(subjectInput().value).toBe(work.subject)
    expect(bodyInput().value).toBe(work.body)
    // The other cards are behind the editor.
    expect(screen.queryByRole('button', { name: 'Friends' })).toBeNull()

    backToBoard()
    expect(card('Friends')).toBeTruthy()
    expect(screen.queryByLabelText('Template name')).toBeNull()
  })

  it('changes a template, its name too', async () => {
    const fetchMock = stubServer([friends, work])
    render(<EmailTemplates />)
    fireEvent.click(await findCard('Friends'))

    fireEvent.change(nameInput(), { target: { value: 'Close friends' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/“Close friends” is saved/)).toBeTruthy()
    const [patchedUrl, init] = requestOf(fetchMock, 'PATCH')
    expect(patchedUrl).toBe(`${url}/template-friends`)
    expect(JSON.parse(init!.body as string)).toMatchObject({ name: 'Close friends' })

    backToBoard()
    expect(card('Close friends')).toBeTruthy()
    expect(card('Work')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Friends' })).toBeNull()
  })

  it('asks before leaving a template with changes that are not saved', async () => {
    stubServer([friends, work])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<EmailTemplates />)
    fireEvent.click(await findCard('Friends'))

    fireEvent.change(bodyInput(), { target: { value: 'Something new' } })
    backToBoard()
    expect(confirm).toHaveBeenCalledOnce()
    expect(bodyInput().value).toBe('Something new')

    confirm.mockReturnValue(true)
    backToBoard()
    expect(card('Friends')).toBeTruthy()
    // Nothing was saved: the card opens on the template as it was.
    fireEvent.click(card('Friends'))
    expect(bodyInput().value).toBe(friends.body)
  })

  it('deletes a template, and its card with it', async () => {
    const fetchMock = stubServer([friends, work])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<EmailTemplates />)
    fireEvent.click(await findCard('Friends'))

    fireEvent.click(screen.getByRole('button', { name: 'Delete template' }))
    expect(await screen.findByText('“Friends” is deleted.')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith(`${url}/template-friends`, { method: 'DELETE' })
    expect(screen.queryByRole('button', { name: 'Friends' })).toBeNull()
    expect(card('Work')).toBeTruthy()
  })

  it('inserts a placeholder where the cursor is', async () => {
    stubServer()
    render(<EmailTemplates />)
    await openNewTemplate()

    fireEvent.change(bodyInput(), { target: { value: 'Hi , welcome' } })
    bodyInput().setSelectionRange(3, 3)
    fireEvent.click(screen.getByRole('button', { name: 'Insert {{name}}' }))
    expect(bodyInput().value).toBe('Hi {{name}}, welcome')
    expect(screen.getByRole('button', { name: 'Insert {{event}}' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Insert {{date}}' })).toBeTruthy()
  })

  it('wraps the selected words in Markdown', async () => {
    stubServer()
    render(<EmailTemplates />)
    await openNewTemplate()

    fireEvent.change(bodyInput(), { target: { value: 'Bring snacks' } })
    bodyInput().setSelectionRange(6, 12)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(bodyInput().value).toBe('Bring **snacks**')
  })

  it('uploads an image and puts it in the message on a line of its own', async () => {
    const fetchMock = stubServer()
    render(<EmailTemplates />)
    await openNewTemplate()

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
    await openNewTemplate()

    const file = new File(['%PDF'], 'menu.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByTestId('template-image-input'), { target: { files: [file] } })
    expect(await screen.findByText('Choose a JPEG, PNG, WebP or AVIF image.')).toBeTruthy()
    expect(fetchMock.mock.calls.some(([requestUrl]) => requestUrl === '/api/uploads')).toBe(false)
  })

  it('shows what the server finds wrong in the template', async () => {
    stubServer()
    render(<EmailTemplates />)
    await openNewTemplate()

    fireEvent.change(bodyInput(), { target: { value: 'See you at {{venue}}' } })
    expect(
      await screen.findByText(
        'body: {{venue}} is not a placeholder. You can use {{name}}, {{event}}, {{date}}',
      ),
    ).toBeTruthy()
  })
})

describe('writing the message with AI', () => {
  const aiButton = () => screen.getByRole('button', { name: 'Write with AI' })
  const ask = (prompt: string) =>
    fireEvent.change(screen.getByLabelText('What should it say?'), { target: { value: prompt } })
  const draftRequests = (fetchMock: ReturnType<typeof stubServer>) =>
    fetchMock.mock.calls
      .filter(([requestUrl]) => requestUrl === `${url}/draft`)
      .map(([, init]) => JSON.parse(init!.body as string) as Record<string, string>)

  it('writes a message from the host’s request, and puts it in when they use it', async () => {
    const fetchMock = stubServer([friends])
    render(<EmailTemplates />)
    fireEvent.click(await findCard('Friends'))

    fireEvent.click(aiButton())
    const dialog = screen.getByRole('dialog', { name: 'Write with AI' })
    // Nothing to send yet.
    expect(within(dialog).getByRole('button', { name: 'Write message' })).toHaveProperty(
      'disabled',
      true,
    )
    ask('Warm and short')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Write message' }))

    await waitFor(() =>
      expect(screen.getByTestId('ai-draft').textContent).toBe(
        'Hi {{name}},\n\nWritten for: Warm and short',
      ),
    )
    // The AI is shown the message the host has. Nothing has changed in the editor yet.
    expect(draftRequests(fetchMock)).toEqual([
      { prompt: 'Warm and short', currentBody: friends.body },
    ])
    expect(bodyInput().value).toBe(friends.body)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Use this message' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(bodyInput().value).toBe('Hi {{name}},\n\nWritten for: Warm and short')
    // It is a change like any other: to save, or to discard.
    expect(screen.getByRole('button', { name: 'Save changes' })).toHaveProperty('disabled', false)
  })

  it('asks again about the message the AI wrote', async () => {
    const fetchMock = stubServer([friends])
    render(<EmailTemplates />)
    fireEvent.click(await findCard('Friends'))
    fireEvent.click(aiButton())

    fireEvent.click(screen.getByRole('button', { name: 'A formal invitation for a work event' }))
    fireEvent.click(screen.getByRole('button', { name: 'Write message' }))
    await screen.findByTestId('ai-draft')

    ask('Shorter')
    fireEvent.click(screen.getByRole('button', { name: 'Ask again' }))
    await waitFor(() =>
      expect(screen.getByTestId('ai-draft').textContent).toBe(
        'Hi {{name}},\n\nWritten for: Shorter',
      ),
    )
    expect(draftRequests(fetchMock)[1]).toEqual({
      prompt: 'Shorter',
      currentBody: 'Hi {{name}},\n\nWritten for: A formal invitation for a work event',
    })
  })

  it('leaves the message alone when the host cancels', async () => {
    stubServer([friends])
    render(<EmailTemplates />)
    fireEvent.click(await findCard('Friends'))
    fireEvent.click(aiButton())

    ask('Warm and short')
    fireEvent.click(screen.getByRole('button', { name: 'Write message' }))
    await screen.findByTestId('ai-draft')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(bodyInput().value).toBe(friends.body)
  })

  it('says why when the AI could not write', async () => {
    stubServer([friends])
    render(<EmailTemplates />)
    fireEvent.click(await findCard('Friends'))
    fireEvent.click(aiButton())

    ask('fail')
    fireEvent.click(screen.getByRole('button', { name: 'Write message' }))
    expect(
      await screen.findByText('The AI could not write a message. Try again later'),
    ).toBeTruthy()
    expect(screen.queryByTestId('ai-draft')).toBeNull()
  })

  it('has no button on a server that cannot write with AI', async () => {
    stubServer([friends], 20, false)
    render(<EmailTemplates />)
    fireEvent.click(await findCard('Friends'))
    expect(screen.getByRole('button', { name: 'Bold' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Write with AI' })).toBeNull()
  })
})
