import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth, type User } from '@/lib/auth'
import { GitHubSignInButton } from './GitHubSignInButton'
import { GoogleSignInButton } from './GoogleSignInButton'

/**
 * Makes a page signed-in only: `<RequireAuth>{(user) => <Page account={user} />}</RequireAuth>`.
 * A visitor who is not signed in gets a sign-in prompt in its place and comes back to the same
 * URL after logging in.
 *
 * This only decides what to show. The server checks the session again on every request that
 * needs one (`requireAuth`), and that check is what protects the data.
 */
export function RequireAuth({ children }: { children: (user: User) => ReactNode }) {
  const { user } = useAuth()
  const { pathname, search, hash } = useLocation()

  if (user) return children(user)

  return (
    <main className="grid min-h-screen place-items-center bg-background px-5.5 py-10 text-foreground">
      {user === undefined ? (
        // Still finding out. Showing the prompt now would flash it at signed-in users.
        <div role="status" aria-label="Checking whether you are signed in">
          <div className="size-6 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none" />
        </div>
      ) : (
        <div className="flex w-full max-w-105 flex-col items-center gap-6 rounded-[18px] border border-border bg-card p-7.5 text-center shadow-sm">
          <Link to="/" className="flex items-center gap-2 text-xl font-bold">
            <img src="/logo.png" alt="" className="size-10 object-contain" />
            EventAI
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Sign in to open your dashboard</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Creating and managing events needs an account. Sign in with GitHub or Google to
              continue.
            </p>
          </div>
          <div className="flex w-full flex-col gap-3">
            <GitHubSignInButton returnTo={pathname + search + hash} className="w-full" />
            <GoogleSignInButton returnTo={pathname + search + hash} className="w-full" />
          </div>
          <Link
            to="/"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
          >
            Back to home
          </Link>
        </div>
      )}
    </main>
  )
}
