import { useEffect, useId, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CalendarDays, CheckCircle2, Clock, MapPin, XCircle } from 'lucide-react'

import { GitHubSignInButton } from '@/components/auth/GitHubSignInButton'
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth, type User } from '@/lib/auth'
import { ApiError, eventStatus, formatEventEnd } from '@/lib/events'
import {
  answerInvitation,
  fetchInvitation,
  type InvitationAnswer,
  type InvitationWithEvent,
} from '@/lib/invitations'

const FALLBACK_IMAGE = '/event_pic.avif'

/** What became of loading the invitation behind a link. */
type Loaded = InvitationWithEvent | 'missing' | 'failed'

/**
 * The page behind a guest's personal link (`/rsvp/<token>`), which the invitation email
 * carries. It needs no account: the token in the address is what identifies the guest, and
 * whoever opens it answers for the invited email. The invitation is in the account of the user
 * with that email, if there is one; signing in here with another account changes nothing.
 */
export function RsvpPage() {
  const { token = '' } = useParams()
  const { user } = useAuth()
  // Kept with the token it belongs to, so another link never shows the answer of this one.
  const [loaded, setLoaded] = useState<{ token: string; result: Loaded } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetchInvitation(token)
      .then((found) => {
        if (!cancelled) setLoaded({ token, result: found ?? 'missing' })
      })
      .catch(() => {
        if (!cancelled) setLoaded({ token, result: 'failed' })
      })
    return () => {
      cancelled = true
    }
  }, [token, attempt])

  const result = loaded?.token === token ? loaded.result : null

  return (
    <main className="min-h-screen bg-background px-5.5 py-10 text-foreground">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <Link to="/" className="flex items-center justify-center gap-2 text-xl font-bold">
          <img src="/logo.png" alt="" className="size-10 object-contain" />
          EventAI
        </Link>

        {/* The form starts from the invitation and the account, so it waits for both. */}
        {result === null || user === undefined ? (
          <div
            role="status"
            aria-label="Loading your invitation"
            className="grid place-items-center py-20"
          >
            <div className="size-6 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none" />
          </div>
        ) : result === 'missing' ? (
          <Notice
            title="This invitation link does not work"
            text="It may be incomplete, or the host has withdrawn the invitation. Ask the host for a new one."
          />
        ) : result === 'failed' ? (
          <Notice
            title="Could not load your invitation"
            text="Check your connection and try again."
            action={
              <Button
                onClick={() => {
                  setLoaded(null)
                  setAttempt((n) => n + 1)
                }}
              >
                Try again
              </Button>
            }
          />
        ) : (
          <Invitation
            key={token}
            token={token}
            initial={result}
            user={user}
            onGone={() => setLoaded({ token, result: 'missing' })}
          />
        )}
      </div>
    </main>
  )
}

function Notice({
  title,
  text,
  action,
}: {
  title: string
  text: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[18px] border border-border bg-card p-7.5 text-center shadow-sm">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      </div>
      {action}
      <Link
        to="/"
        className="text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
      >
        Back to home
      </Link>
    </div>
  )
}

function Invitation({
  token,
  initial,
  user,
  onGone,
}: {
  token: string
  initial: InvitationWithEvent
  user: User | null
  /** The invitation turned out to be withdrawn while the page was open. */
  onGone: () => void
}) {
  const id = useId()
  const { logout } = useAuth()
  const [{ invitation, event }, setCurrent] = useState(initial)
  // The invited guest's own account: the one with the invited email. Any other account that
  // happens to be signed in has nothing to do with this invitation.
  const own = user !== null && initial.invitation.userId === user.id ? user : null
  // What the host entered comes first; the guest's own account fills what is missing.
  const [firstName, setFirstName] = useState(initial.invitation.firstName ?? own?.firstName ?? '')
  const [lastName, setLastName] = useState(initial.invitation.lastName ?? own?.lastName ?? '')
  const [phone, setPhone] = useState(initial.invitation.phone ?? '')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  // An answered invitation shows the answer; the form comes back when the guest asks for it.
  const [editing, setEditing] = useState(false)
  // Which of the two buttons sent the form.
  const chosen = useRef<InvitationAnswer['status']>('accepted')

  const start = new Date(event.startsAt)
  const endsAt = formatEventEnd(event)
  // An event that is over takes no answers any more, a first one as little as a changed one.
  // Worked out when the page is shown; the server decides for good when an answer is sent.
  const [ended] = useState(() => eventStatus(event, new Date()) === 'Past')
  // Why the buttons are off, when they are.
  const closed = ended || !event.rsvpEnabled
  const answered = invitation.status !== 'pending'
  const going = invitation.status === 'accepted'
  const showForm = !answered || editing
  const name = `${invitation.firstName ?? ''} ${invitation.lastName ?? ''}`.trim()

  // When the guest swaps the form for the answer or back, what they were on is gone from the
  // page, so the keyboard and screen readers are taken to what replaced it.
  const answerHeading = useRef<HTMLHeadingElement>(null)
  const firstField = useRef<HTMLInputElement>(null)
  const swapped = useRef(false)
  useEffect(() => {
    if (!swapped.current) return
    swapped.current = false
    ;(showForm ? firstField : answerHeading).current?.focus()
  }, [showForm])

  const send = async (status: InvitationAnswer['status']) => {
    if (sending) return
    setSending(true)
    setError('')
    try {
      setCurrent(await answerInvitation(token, { status, firstName, lastName, phone }))
      if (showForm) {
        swapped.current = true
        setEditing(false)
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) onGone()
      else {
        setError(
          err instanceof ApiError
            ? err.messages.join(' ')
            : 'Could not save your answer. Check your connection and try again.',
        )
      }
    } finally {
      setSending(false)
    }
  }

  /** Back to the answer as it stands, dropping what was typed over it. */
  const keepAnswer = () => {
    setFirstName(invitation.firstName ?? '')
    setLastName(invitation.lastName ?? '')
    setPhone(invitation.phone ?? '')
    setError('')
    swapped.current = true
    setEditing(false)
  }

  const errorNote = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  )

  return (
    <div className="overflow-hidden rounded-[18px] border border-border bg-card shadow-sm">
      <img
        src={event.imageUrl ?? FALLBACK_IMAGE}
        alt=""
        className="h-44 w-full object-cover"
        onError={(e) => {
          // A picture that no longer loads makes way for the stand-in, once.
          if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) e.currentTarget.src = FALLBACK_IMAGE
        }}
      />

      <div className="flex flex-col gap-6 p-7.5">
        <div>
          <p className="text-sm font-semibold text-primary">You are invited</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">{event.title}</h1>

          <ul className="mt-4 flex flex-col gap-2 text-sm">
            <li className="flex items-center gap-2">
              <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
              {start.toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}
            </li>
            <li className="flex items-center gap-2">
              <Clock className="size-4 shrink-0 text-muted-foreground" />
              {start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
              {endsAt && ` – ${endsAt}`}
            </li>
            {event.location && (
              <li className="flex items-center gap-2">
                <MapPin className="size-4 shrink-0 text-muted-foreground" />
                {event.location}
              </li>
            )}
          </ul>

          {event.description && (
            <p className="mt-4 text-sm whitespace-pre-line text-muted-foreground">
              {event.description}
            </p>
          )}
        </div>

        {showForm ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              void send(chosen.current)
            }}
          >
            <h2 className="text-base font-semibold">
              {answered ? 'Change your answer' : 'Will you be there?'}
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-first`}>First name</Label>
                <Input
                  id={`${id}-first`}
                  ref={firstField}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  maxLength={100}
                  autoComplete="given-name"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-last`}>Last name</Label>
                <Input
                  id={`${id}-last`}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  maxLength={100}
                  autoComplete="family-name"
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-phone`}>
                Phone number <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={`${id}-phone`}
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                maxLength={30}
                // What the server accepts: digits with an optional +, spaces, dots, dashes, brackets.
                pattern="\+?[\d\s().\-]*\d[\d\s().\-]*"
                title="Digits, with an optional + in front, spaces, dots, dashes and brackets"
                autoComplete="tel"
              />
            </div>

            <p className="text-sm text-muted-foreground">
              Invited as <span className="font-medium text-foreground">{invitation.email}</span>
            </p>

            {closed && (
              <p className="rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-700">
                {ended
                  ? 'This event has ended, so it can no longer be answered.'
                  : 'The host is not taking answers for this event at the moment.'}
              </p>
            )}

            {errorNote}

            <div className="grid gap-3 sm:grid-cols-2">
              <Button
                type="submit"
                variant="success"
                disabled={sending || closed}
                onClick={() => (chosen.current = 'accepted')}
              >
                <CheckCircle2 />
                Accept
              </Button>
              <Button
                type="submit"
                variant="outline"
                disabled={sending || closed}
                onClick={() => (chosen.current = 'declined')}
              >
                <XCircle />
                Decline
              </Button>
            </div>

            {answered && (
              <Button type="button" variant="ghost" disabled={sending} onClick={keepAnswer}>
                Keep my answer
              </Button>
            )}
          </form>
        ) : (
          <section
            aria-labelledby={`${id}-answer`}
            className={`flex flex-col items-center gap-4 rounded-xl border px-5 py-7 text-center ${
              going ? 'border-green-200 bg-green-50' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <span
              className={`grid size-14 place-items-center rounded-full ${
                going ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-600'
              }`}
            >
              {going ? <CheckCircle2 className="size-8" /> : <XCircle className="size-8" />}
            </span>

            <div>
              <h2
                id={`${id}-answer`}
                ref={answerHeading}
                tabIndex={-1}
                className={`text-xl font-bold tracking-tight outline-none ${
                  going ? 'text-green-900' : 'text-slate-900'
                }`}
              >
                {going ? 'You are going' : 'You declined'}
              </h2>
              <p
                role="status"
                className={`mt-1 text-sm ${going ? 'text-green-800' : 'text-slate-600'}`}
              >
                {going
                  ? 'The host has your answer and is expecting you.'
                  : 'The host has your answer and knows you cannot come.'}
              </p>
            </div>

            <dl className="grid w-full grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-white/70 px-4 py-3 text-left text-sm text-slate-900">
              {name && (
                <>
                  <dt className="text-slate-500">Name</dt>
                  <dd className="font-medium break-words">{name}</dd>
                </>
              )}
              {invitation.phone && (
                <>
                  <dt className="text-slate-500">Phone</dt>
                  <dd className="font-medium break-words">{invitation.phone}</dd>
                </>
              )}
              <dt className="text-slate-500">Email</dt>
              <dd className="font-medium break-all">{invitation.email}</dd>
            </dl>

            {ended ? (
              <p className="text-sm text-slate-600">
                This event has ended, so your answer can no longer be changed.
              </p>
            ) : event.rsvpEnabled ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setError('')
                  swapped.current = true
                  setEditing(true)
                }}
              >
                Change my answer
              </Button>
            ) : (
              <p className="text-sm text-slate-600">
                The host is not taking changes for this event at the moment.
              </p>
            )}
          </section>
        )}

        <div className="border-t border-border pt-5 text-sm">
          {own ? (
            <p className="text-muted-foreground">
              Signed in as{' '}
              <span className="font-medium text-foreground">
                {`${own.firstName} ${own.lastName}`.trim()} ({own.email})
              </span>
              . This invitation is in your account.
            </p>
          ) : user ? (
            <div className="flex flex-col gap-3">
              <p className="text-muted-foreground">
                This invitation is for{' '}
                <span className="font-medium text-foreground">{invitation.email}</span>. You are
                signed in as <span className="font-medium text-foreground">{user.email}</span>, so
                it is not in your account. You can still answer for {invitation.email}.
              </p>
              <button
                type="button"
                onClick={() => void logout()}
                className="self-start font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
              >
                Log out
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-muted-foreground">
                <span className="font-medium text-foreground">Have an account, or want one?</span>{' '}
                Sign in with <span className="font-medium text-foreground">{invitation.email}</span>{' '}
                to keep this invitation in your account. You can also answer without signing in.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <GitHubSignInButton returnTo={`/rsvp/${encodeURIComponent(token)}`} />
                <GoogleSignInButton returnTo={`/rsvp/${encodeURIComponent(token)}`} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
