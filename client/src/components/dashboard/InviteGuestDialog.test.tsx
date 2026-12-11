import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/events'
import InviteGuestDialog, { type GuestDetails } from './InviteGuestDialog'

type Submit = (guest: GuestDetails) => Promise<string | void> | string | void

function renderDialog(onSubmit: Submit = () => {}) {
  const submit = vi.fn(onSubmit)
  const onOpenChange = vi.fn()
  render(
    <InviteGuestDialog
      open
      onOpenChange={onOpenChange}
      description="They get an email with a link."
      submitLabel="Send invitation"
      onSubmit={submit}
    />,
  )
  return { submit, onOpenChange }
}

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }))

describe('InviteGuestDialog', () => {
  it('hands over the guest, trimmed and with the email in lower case, then closes', async () => {
    const { submit, onOpenChange } = renderDialog()
    expect(screen.getByRole('dialog', { name: 'Invite a guest' })).toBeTruthy()
    expect(screen.getByText('They get an email with a link.')).toBeTruthy()

    type('First name', ' Grace ')
    type('Last name', 'Hopper')
    type('Email', ' Grace@Example.com ')
    type(/Phone number/, ' +1 555 010 0199 ')
    send()

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(submit).toHaveBeenCalledExactlyOnceWith({
      firstName: 'Grace',
      lastName: 'Hopper',
      email: 'grace@example.com',
      phone: '+1 555 010 0199',
    })
  })

  it('needs only an email', async () => {
    const { submit } = renderDialog()
    type('Email', 'alan@example.com')
    send()
    await waitFor(() => expect(submit).toHaveBeenCalled())
    expect(submit).toHaveBeenCalledWith({
      firstName: '',
      lastName: '',
      email: 'alan@example.com',
      phone: '',
    })
  })

  it('asks for the email in the browser, without calling back', () => {
    const { submit } = renderDialog()
    const email = screen.getByLabelText('Email') as HTMLInputElement
    expect(email.required).toBe(true)
    expect(email.type).toBe('email')
    expect((screen.getByLabelText(/Phone number/) as HTMLInputElement).required).toBe(false)
    expect(submit).not.toHaveBeenCalled()
  })

  it('stays open and says why when the guest is refused with a message', async () => {
    const { onOpenChange } = renderDialog(() => 'grace@example.com is already invited.')
    type('Email', 'grace@example.com')
    send()
    expect((await screen.findByRole('alert')).textContent).toBe(
      'grace@example.com is already invited.',
    )
    expect(onOpenChange).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('grace@example.com')
  })

  it('shows the messages of the server when it refuses the guest', async () => {
    renderDialog(async () => {
      throw new ApiError(400, ['phone must be a phone number, e.g. +1 555 010 0199'])
    })
    type('Email', 'grace@example.com')
    send()
    expect((await screen.findByRole('alert')).textContent).toBe(
      'phone must be a phone number, e.g. +1 555 010 0199',
    )
  })

  it('says so when the server cannot be reached', async () => {
    renderDialog(async () => {
      throw new TypeError('Failed to fetch')
    })
    type('Email', 'grace@example.com')
    send()
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not invite the guest. Check your connection and try again.',
    )
  })

  it('does not submit a form it is placed in', async () => {
    const outer = vi.fn((e: React.FormEvent) => e.preventDefault())
    const submit = vi.fn()
    render(
      <form onSubmit={outer}>
        <InviteGuestDialog
          open
          onOpenChange={() => {}}
          description="They get an email with a link."
          submitLabel="Add guest"
          onSubmit={submit}
        />
      </form>,
    )
    type('Email', 'grace@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Add guest' }))
    await waitFor(() => expect(submit).toHaveBeenCalled())
    expect(outer).not.toHaveBeenCalled()
  })

  it('closes without calling back on Cancel', () => {
    const { submit, onOpenChange } = renderDialog()
    type('Email', 'grace@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(submit).not.toHaveBeenCalled()
  })
})
