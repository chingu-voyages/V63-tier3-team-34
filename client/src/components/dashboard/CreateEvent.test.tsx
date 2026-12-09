import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, uploadEventImage } from '@/lib/events'
import CreateEvent, { type EventData } from './CreateEvent'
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
    invitedGuests: [{ id: 7, firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.com' }],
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
