import { useId, useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError } from '@/lib/events'

/** What the dialog collects about a guest. Only the email is required; the rest may be `''`. */
export interface GuestDetails {
  firstName: string
  lastName: string
  email: string
  phone: string
}

interface InviteGuestDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Says what happens to the guest, e.g. "We email them a link to answer." */
  description: string
  /** Label of the button that submits, e.g. "Send invitation". */
  submitLabel: string
  /**
   * Called with the trimmed values, the email in lower case. The dialog closes when this is
   * done. To keep it open and tell the host why, return the message, or reject with an
   * `ApiError`.
   */
  onSubmit: (guest: GuestDetails) => Promise<string | void> | string | void
  /** More to ask, under the guest's fields: which email they get, for one. */
  children?: ReactNode
}

const empty: GuestDetails = { firstName: '', lastName: '', email: '', phone: '' }

/** Asks the host for one guest: name, email and phone number. */
export default function InviteGuestDialog({
  open,
  onOpenChange,
  description,
  submitLabel,
  onSubmit,
  children,
}: InviteGuestDialogProps) {
  const id = useId()
  const [guest, setGuest] = useState(empty)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const set = (field: keyof GuestDetails) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setGuest((current) => ({ ...current, [field]: e.target.value }))

  const close = () => {
    setGuest(empty)
    setError('')
    onOpenChange(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // The dialog can sit inside another form (the event form). React passes events on to the
    // parents of a component even when it is drawn elsewhere on the page, and this submit
    // must not save that form.
    e.stopPropagation()
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      const refused = await onSubmit({
        firstName: guest.firstName.trim(),
        lastName: guest.lastName.trim(),
        email: guest.email.trim().toLowerCase(),
        phone: guest.phone.trim(),
      })
      if (refused) setError(refused)
      else close()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.messages.join(' ')
          : 'Could not invite the guest. Check your connection and try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (submitting) return
        if (next) onOpenChange(true)
        else close()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Invite a guest</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-first`}>First name</Label>
              <Input
                id={`${id}-first`}
                value={guest.firstName}
                onChange={set('firstName')}
                maxLength={100}
                autoComplete="off"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-last`}>Last name</Label>
              <Input
                id={`${id}-last`}
                value={guest.lastName}
                onChange={set('lastName')}
                maxLength={100}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-email`}>Email</Label>
            <Input
              id={`${id}-email`}
              type="email"
              required
              value={guest.email}
              onChange={set('email')}
              placeholder="guest@example.com"
              autoComplete="off"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-phone`}>
              Phone number <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id={`${id}-phone`}
              type="tel"
              value={guest.phone}
              onChange={set('phone')}
              maxLength={30}
              // What the server accepts: digits with an optional +, spaces, dots, dashes, brackets.
              pattern="\+?[\d\s().\-]*\d[\d\s().\-]*"
              title="Digits, with an optional + in front, spaces, dots, dashes and brackets"
              autoComplete="off"
            />
          </div>

          {children}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={submitting} onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Inviting...' : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
