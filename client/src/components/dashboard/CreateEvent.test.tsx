import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, uploadEventImage } from '@/lib/events'
import CreateEvent, { type EventData, type InvitedGuest } from './CreateEvent'
import { loadDraftImage } from './eventDraft'

vi.mock('@/lib/events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/events')>()),
  uploadEventImage: vi.fn(),
}))
// The picture of a draft comes out of the browser's storage, which jsdom does not have.
vi.mock('./eventDraft', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./eventDraft')>()),
  loadDraftImage: vi.fn(),
}))

const storedImage = 'https://storage.example.com/events/user/old.png'
const uploadedImage = 'https://storage.example.com/events/user/new.png'

// Every required field is filled, so the form can be walked through to "Save Changes". The
// location is under 3 characters, which keeps the form from asking for location suggestions.
const event: EventData = {
  id: 'ba34b75b-bd29-4ed8-944a-31ec5d690cd8',
  title: 'Annual Holiday Gala',
  description: '',
  date: '2026-12-05',
  time: '19:00',
  location: 'HQ',
  eventType: 'Social',
  image: '',
  maxGuests: 30,
  admissionPrice: 50,
}

const png = new File(['image bytes'], 'gala.png', { type: 'image/png' })

// jsdom has no object URLs.
const createObjectURL = vi.fn(() => 'blob:preview')
const revokeObjectURL = vi.fn()

beforeEach(() => {
  vi.mocked(uploadEventImage).mockReset().mockResolvedValue(uploadedImage)
  vi.mocked(loadDraftImage).mockReset().mockResolvedValue(null)
  createObjectURL.mockClear()
  revokeObjectURL.mockClear()
  Object.assign(URL, { createObjectURL, revokeObjectURL })
})

afterEach(() => {
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

function renderForm(initialEvent: EventData = event) {
  const onSave = vi.fn(async (_event: EventData) => {})
  const view = render(
    <CreateEvent initialEvent={initialEvent} onSave={onSave} onCancel={vi.fn()} />,
  )
  const fileInput = view.container.querySelector<HTMLInputElement>('input[type="file"]')!
  return { onSave, fileInput, ...view }
}

const pick = (input: HTMLInputElement, file: File) =>
  fireEvent.change(input, { target: { files: [file] } })

/** From the first tab to the last, then the save button. */
function save() {
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
}

const preview = () => screen.queryByAltText('Event image preview')

describe('the image of the event form', () => {
  it('takes image files only', () => {
    const { fileInput } = renderForm()
    expect(fileInput.accept).toBe('image/jpeg,image/png,image/webp,image/avif')
    expect(screen.queryByPlaceholderText('https://...')).toBeNull()
  })

  it('previews a picked file without uploading it', () => {
    const { fileInput } = renderForm()
    expect(preview()).toBeNull()

    pick(fileInput, png)

    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(png)
    expect(preview()).toHaveProperty('src', 'blob:preview')
    expect(uploadEventImage).not.toHaveBeenCalled()
  })

  it('uploads the file when the form is saved and saves the event with its URL', async () => {
    const { fileInput, onSave } = renderForm()
    pick(fileInput, png)
    save()

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(uploadEventImage).toHaveBeenCalledExactlyOnceWith(png)
    expect(onSave.mock.calls[0]![0]).toMatchObject({ title: event.title, image: uploadedImage })
  })

  it('keeps the image an event already has when no file is picked', async () => {
    const { onSave } = renderForm({ ...event, image: storedImage })
    expect(preview()).toHaveProperty('src', storedImage)
    save()

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(uploadEventImage).not.toHaveBeenCalled()
    expect(onSave.mock.calls[0]![0]).toMatchObject({ image: storedImage })
  })

  it('replaces the image an event already has', async () => {
    const { fileInput, onSave } = renderForm({ ...event, image: storedImage })
    pick(fileInput, png)
    expect(preview()).toHaveProperty('src', 'blob:preview')
    save()

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]![0]).toMatchObject({ image: uploadedImage })
  })

  it('removes the image with the Remove button', async () => {
    const { onSave } = renderForm({ ...event, image: storedImage })
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(preview()).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
    save()

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]![0]).toMatchObject({ image: '' })
  })

  it('forgets a picked file that is removed again, and releases its preview', async () => {
    const { fileInput, onSave } = renderForm()
    pick(fileInput, png)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview')
    save()

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(uploadEventImage).not.toHaveBeenCalled()
    expect(onSave.mock.calls[0]![0]).toMatchObject({ image: '' })
  })

  it.each([
    [
      'a file that is not an accepted image',
      new File(['%PDF'], 'flyer.pdf', { type: 'application/pdf' }),
      'Choose a JPEG, PNG, WebP or AVIF image.',
    ],
    [
      'an image over 5 MB',
      Object.defineProperty(new File(['x'], 'huge.png', { type: 'image/png' }), 'size', {
        value: 5 * 1024 * 1024 + 1,
      }),
      'Choose an image of 5 MB or smaller.',
    ],
  ])('refuses %s and keeps the image it had', (_name, file, message) => {
    const { fileInput } = renderForm({ ...event, image: storedImage })
    pick(fileInput, file)

    expect(screen.getByRole('alert')).toHaveProperty('textContent', message)
    expect(preview()).toHaveProperty('src', storedImage)
    expect(createObjectURL).not.toHaveBeenCalled()
  })

  it('does not save the event when the upload fails, and says why', async () => {
    vi.mocked(uploadEventImage).mockRejectedValue(
      new ApiError(413, ['The image must be 5 MB or smaller']),
    )
    const { fileInput, onSave } = renderForm()
    pick(fileInput, png)
    save()

    expect((await screen.findByRole('alert')).textContent).toContain(
      'The image must be 5 MB or smaller',
    )
    expect(onSave).not.toHaveBeenCalled()

    // The file is still picked: saving again tries the upload again.
    vi.mocked(uploadEventImage).mockResolvedValue(uploadedImage)
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(uploadEventImage).toHaveBeenCalledTimes(2)
  })

  it('does not upload the file again when saving the event failed the first time', async () => {
    const { fileInput, onSave } = renderForm()
    onSave.mockRejectedValueOnce(new ApiError(400, ['title cannot be empty']))
    pick(fileInput, png)
    save()
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    expect(uploadEventImage).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[1]![0]).toMatchObject({ image: uploadedImage })
  })
})

describe('the event form of a visitor who is not signed in', () => {
  it('hands over what was filled in, and the picked file, without uploading anything', async () => {
    const onSave = vi.fn(async (_event: EventData, _image: File | null) => {})
    const { container } = render(<CreateEvent signedOut onSave={onSave} onCancel={vi.fn()} />)
    const type = (element: Element, value: string) =>
      fireEvent.change(element, { target: { value } })
    type(screen.getByPlaceholderText('Enter event title'), 'Launch Party')
    type(container.querySelector('input[type="date"]')!, '2999-03-04')
    type(container.querySelector('input[type="time"]')!, '18:30')
    type(screen.getByPlaceholderText('Search for a city worldwide...'), 'HQ')
    pick(container.querySelector('input[type="file"]')!, png)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    type(screen.getByPlaceholderText('e.g. 50'), '40')
    type(screen.getByPlaceholderText('0 for free events'), '0')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(uploadEventImage).not.toHaveBeenCalled()
    const [saved, image] = onSave.mock.calls[0]!
    expect(saved).toMatchObject({
      title: 'Launch Party',
      date: '2999-03-04',
      time: '18:30',
      location: 'HQ',
      image: '',
      maxGuests: 40,
      admissionPrice: 0,
      isPublic: true,
      rsvpEnabled: true,
    })
    expect(image).toBe(png)
    // The form is still there, as it was, should the visitor not sign in after all.
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    expect(preview()).toHaveProperty('src', 'blob:preview')
  })
})

describe('the event form of a draft that was filled in before signing in', () => {
  const draftEvent: EventData = {
    ...event,
    id: undefined,
    isPublic: false,
    rsvpEnabled: true,
    invitedGuests: [
      { firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.com', phone: '' },
    ],
    coordinates: { lat: 25.76, lon: -80.19 },
  }
  const value = (element: Element) => (element as HTMLInputElement).value

  it('opens on the last step, as a new event, with everything in place', async () => {
    const onSave = vi.fn(async (_event: EventData, _image: File | null) => {})
    const { container } = render(
      <CreateEvent
        draft={{ event: draftEvent, image: 'none' }}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Create Event' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe(
      'Your event is right where you left it.Check it over, then press Save Event.',
    )
    // The last step, with the choices that were made on it.
    const [isPublic, rsvpEnabled] = screen.getAllByRole<HTMLInputElement>('checkbox')
    expect([isPublic!.checked, rsvpEnabled!.checked]).toEqual([false, true])

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    expect(value(screen.getByPlaceholderText('e.g. 50'))).toBe('30')
    expect(value(screen.getByPlaceholderText('0 for free events'))).toBe('50')
    expect(screen.getByText('Grace Hopper')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    expect(value(screen.getByPlaceholderText('Enter event title'))).toBe('Annual Holiday Gala')
    expect(value(container.querySelector('input[type="date"]')!)).toBe('2026-12-05')
    expect(value(container.querySelector('input[type="time"]')!)).toBe('19:00')
    expect(value(screen.getByPlaceholderText('Search for a city worldwide...'))).toBe('HQ')
    expect(value(screen.getByRole('combobox'))).toBe('Social')
    expect(loadDraftImage).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]).toEqual([{ ...draftEvent, image: '' }, null])
  })

  it('can be saved at once', async () => {
    const onSave = vi.fn(async (_event: EventData, _image: File | null) => {})
    render(
      <CreateEvent
        draft={{ event: draftEvent, image: 'none' }}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]![0]).toEqual({ ...draftEvent, image: '' })
  })

  it('gets its picture back and uploads it when the event is saved', async () => {
    vi.mocked(loadDraftImage).mockResolvedValue(png)
    const onSave = vi.fn(async (_event: EventData, _image: File | null) => {})
    render(
      <CreateEvent
        draft={{ event: draftEvent, image: 'kept' }}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(png))
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(uploadEventImage).toHaveBeenCalledExactlyOnceWith(png)
    expect(onSave.mock.calls[0]![0]).toMatchObject({ image: uploadedImage })
    expect(screen.getByRole('status').textContent).not.toContain('picture')
  })

  it.each([
    ['the browser would not keep', 'lost' as const],
    ['the browser no longer has', 'kept' as const],
  ])('asks for the picture again when %s it', async (_name, image) => {
    const { container } = render(
      <CreateEvent draft={{ event: draftEvent, image }} onSave={vi.fn()} onCancel={vi.fn()} />,
    )
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain(
        'Its picture could not be kept: choose it again under Event Details.',
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    pick(container.querySelector('input[type="file"]')!, png)
    expect(screen.getByRole('status').textContent).not.toContain('picture')
  })
})

describe('the guests of a new event', () => {
  // A draft is the short way to a new event whose required fields are all filled in.
  const newEvent: EventData = { ...event, id: undefined, invitedGuests: [] }

  function renderNew(props: Partial<React.ComponentProps<typeof CreateEvent>> = {}) {
    const onSave = vi.fn(async (_event: EventData, _image: File | null) => {})
    render(
      <CreateEvent
        draft={{ event: newEvent, image: 'none' }}
        onSave={onSave}
        onCancel={vi.fn()}
        {...props}
      />,
    )
    // The draft opens on the last step; the guests are one step back.
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    return { onSave }
  }

  const invite = (guest: { first?: string; last?: string; email: string; phone?: string }) => {
    fireEvent.click(screen.getByRole('button', { name: 'Invite guest' }))
    const dialog = screen.getByRole('dialog', { name: 'Invite a guest' })
    const type = (label: string | RegExp, value: string) =>
      fireEvent.change(within(dialog).getByLabelText(label), { target: { value } })
    type('First name', guest.first ?? '')
    type('Last name', guest.last ?? '')
    type('Email', guest.email)
    type(/Phone number/, guest.phone ?? '')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add guest' }))
  }

  it('are added one at a time in a dialog, without saving the event', async () => {
    const { onSave } = renderNew()
    expect(screen.getByText('No guests invited yet.')).toBeTruthy()
    expect(screen.queryByPlaceholderText('Search first or last name...')).toBeNull()

    invite({ first: 'Grace', last: 'Hopper', email: 'Grace@example.com', phone: '555 0100' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Grace Hopper')).toBeTruthy()
    expect(screen.getByText('grace@example.com · 555 0100')).toBeTruthy()
    expect(screen.getByText('1 to invite')).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('go out with the event when it is saved', async () => {
    const { onSave } = renderNew()
    invite({ first: 'Grace', email: 'grace@example.com' })
    await screen.findByText('1 to invite')
    invite({ email: 'alan@example.com' })
    await screen.findByText('2 to invite')

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('Saving the event emails an invitation to 2 guests.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]![0].invitedGuests).toEqual([
      { firstName: 'Grace', lastName: '', email: 'grace@example.com', phone: '' },
      { firstName: '', lastName: '', email: 'alan@example.com', phone: '' },
    ])
  })

  it('cannot be on the list twice', async () => {
    renderNew()
    invite({ email: 'grace@example.com' })
    await screen.findByText('1 to invite')
    invite({ first: 'Grace', email: ' GRACE@example.com' })
    expect((await screen.findByRole('alert')).textContent).toBe(
      'grace@example.com is already on the list.',
    )
    expect(screen.getByText('1 to invite')).toBeTruthy()
  })

  it('cannot include the host', async () => {
    renderNew({ hostEmail: 'Ada@example.com' })
    invite({ email: 'ada@EXAMPLE.com' })
    expect((await screen.findByRole('alert')).textContent).toBe(
      'That is your own email address. You are hosting this event, so you cannot invite yourself.',
    )
    expect(screen.getByText('No guests invited yet.')).toBeTruthy()
  })

  it('can be taken off the list again', async () => {
    renderNew()
    invite({ first: 'Grace', last: 'Hopper', email: 'grace@example.com' })
    await screen.findByText('1 to invite')
    invite({ email: 'alan@example.com' })
    await screen.findByText('2 to invite')

    fireEvent.click(screen.getByRole('button', { name: 'Remove Grace Hopper' }))
    expect(screen.queryByText('Grace Hopper')).toBeNull()
    // A guest without a name goes by their email.
    expect(screen.getByRole('button', { name: 'Remove alan@example.com' })).toBeTruthy()
    expect(screen.getByText('1 to invite')).toBeTruthy()
  })

  it('are capped at what the server takes in one go', async () => {
    const guests = Array.from({ length: 100 }, (_, i) => ({
      firstName: '',
      lastName: '',
      email: `guest${i}@example.com`,
      phone: '',
    }))
    render(
      <CreateEvent
        draft={{ event: { ...newEvent, invitedGuests: guests }, image: 'none' }}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    invite({ email: 'one-too-many@example.com' })
    expect((await screen.findByRole('alert')).textContent).toContain(
      'You can invite 100 guests with a new event.',
    )
    expect(screen.getByText('100 to invite')).toBeTruthy()
  })

  it('of a draft from before guests had a phone number are kept', async () => {
    const old = { id: 7, firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.com' }
    const onSave = vi.fn(async (_event: EventData, _image: File | null) => {})
    render(
      <CreateEvent
        draft={{
          event: { ...newEvent, invitedGuests: [old as unknown as InvitedGuest] },
          image: 'none',
        }}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]![0].invitedGuests).toEqual([
      { firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.com', phone: '' },
    ])
  })

  it('are told that the emails wait for the sign-in when the visitor is a guest', () => {
    renderNew({ signedOut: true })
    expect(
      screen.getByText(/The invitations are emailed once you have signed in and saved the event\./),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.queryByText(/Saving the event emails/)).toBeNull()
  })

  it('are invited from the page of an event that exists, not from its edit form', async () => {
    const { onSave } = renderForm()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText("Guests are invited from the event's page")).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Invite guest' })).toBeNull()
    expect(screen.queryByText('No guests invited yet.')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty('invitedGuests')
  })
})
