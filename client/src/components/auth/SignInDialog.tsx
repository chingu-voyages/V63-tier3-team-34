import { Zap } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { GitHubSignInButton } from './GitHubSignInButton'
import { GoogleSignInButton } from './GoogleSignInButton'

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

/**
 * The one sign-in dialog of the app: the homepage opens it from "Sign In", the guest demo when
 * a visitor is about to save their event.
 */
export function SignInDialog({
  open,
  onOpenChange,
  returnTo,
  authError = null,
  description = 'Sign in with your GitHub or Google account to create and manage your events.',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The client path the browser comes back to after logging in. */
  returnTo: string
  /** The code of a login that just failed. */
  authError?: string | null
  description?: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[18px] p-7.5 sm:max-w-115">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground [&_svg]:size-6">
          <Zap />
        </span>
        <DialogHeader>
          <DialogTitle>Welcome to EventAI</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {authError && (
          <p role="alert" className="text-sm text-destructive">
            {authErrorMessages[authError] ?? 'Sign-in failed. Please try again.'}
          </p>
        )}
        <div className="flex flex-col gap-3">
          <GitHubSignInButton returnTo={returnTo} />
          <GoogleSignInButton returnTo={returnTo} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
