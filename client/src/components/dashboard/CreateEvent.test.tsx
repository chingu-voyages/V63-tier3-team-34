import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, uploadEventImage } from '@/lib/events'
import CreateEvent, { type EventData } from './CreateEvent'

vi.mock('@/lib/events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/events')>()),
  uploadEventImage: vi.fn(),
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
