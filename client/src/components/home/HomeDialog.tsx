import { useLocation } from 'react-router-dom'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { featuredEvent } from '@/data/events'
import { Check, MapPin, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { GitHubSignInButton } from '@/components/auth/GitHubSignInButton'
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton'

/** Why a login failed, by the `authError` code the server puts in the URL (see server/AGENTS.md). */
// The code does not say which provider the login was with, so the messages fit both.
const authErrorMessages: Record<string, string> = {
  access_denied: 'The sign-in was cancelled.',
  email_unverified:
    'That account has no verified email address. Verify one with GitHub or Google, then try again.',
  invalid_state: 'That sign-in took too long or was not started here. Please try again.',
  provider_error: 'The sign-in could not be completed. Please try again.',
  not_configured: 'That sign-in option is not set up on this server yet.',
}

export function HomeDialog({
  modal,
  setModal,
  authError,
  city,
  setCity,
  joined,
  rsvp,
}: {
  modal: string | null
  setModal: (modal: string | null) => void
  /** The code of a login that just failed, shown in the sign-in dialog. */
  authError: string | null
  city: string
  setCity: (city: string) => void
  joined: string[]
  rsvp: (id: string) => void
}) {
  // After logging in, the browser comes back to the page the dialog was opened on.
  const { pathname, search, hash } = useLocation()
  return (
    <Dialog
      open={modal !== null}
      onOpenChange={(open) => {
        if (!open) setModal(null)
      }}
    >
      <DialogContent className="rounded-[18px] p-7.5 sm:max-w-115">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground [&_svg]:size-6">
          <Zap />
        </span>
        <DialogHeader>
          <DialogTitle>
            {modal === 'demo'
              ? 'Your guest demo is ready'
              : modal === 'signin'
                ? 'Welcome to EventAI'
                : modal === 'location'
                  ? 'Find your community'
                  : modal}
          </DialogTitle>
          <DialogDescription>
            {modal === 'demo'
              ? 'Try a local preview of our frictionless RSVP. No account or credit card needed.'
              : modal === 'signin'
                ? 'Sign in with your GitHub or Google account to create and manage your events.'
                : modal === 'location'
                  ? 'Choose a nearby city to explore this event browsing preview.'
                  : `${modal} information will be available when EventAI launches. This homepage is a preview.`}
          </DialogDescription>
        </DialogHeader>
        {modal === 'demo' && (
          <div className="flex flex-col gap-4 [&_small]:text-muted-foreground">
            <h3>{featuredEvent.title}</h3>
            <Button variant="success" onClick={() => rsvp(featuredEvent.id)}>
              {joined.includes(featuredEvent.id) ? (
                <>
                  <Check /> RSVP confirmed — you’re going!
                </>
              ) : (
                'Try 1-Tap RSVP'
              )}
            </Button>
            <small>This is a demo RSVP. No real reservation is made.</small>
          </div>
        )}
        {modal === 'signin' && authError && (
          <p role="alert" className="text-sm text-destructive">
            {authErrorMessages[authError] ?? 'Sign-in failed. Please try again.'}
          </p>
        )}
        {modal === 'signin' && (
          <div className="flex flex-col gap-3">
            <GitHubSignInButton returnTo={pathname + search + hash} />
            <GoogleSignInButton returnTo={pathname + search + hash} />
          </div>
        )}
        {modal === 'location' && (
          <div className="flex flex-col gap-3">
            {['Miami', 'Miami Beach', 'Fort Lauderdale'].map((location) => (
              <Button
                variant="secondary"
                key={location}

                onClick={() => {
                  setCity(location)
                  setModal(null)
                }}
              >
                <MapPin /> {location} {city === location && <Check />}
              </Button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
