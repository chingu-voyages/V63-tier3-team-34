import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { SignInDialog } from '@/components/auth/SignInDialog'
import { useAuth } from '@/lib/auth'
import CreateEvent, { type EventData } from './CreateEvent'
import DashboardBanner from './DashboardBanner'
import { discardEventDraft, readEventDraft, saveEventDraft } from './eventDraft'

/** Where a guest lands after signing in: the dashboard opens their event there, ready to save. */
const DASHBOARD_PATH = '/eventdashboard'

/**
 * "Try Demo": the dashboard as a visitor who is not signed in gets it. There is no navigation
 * and no account, only the create-event form. It can be filled in to the last step; saving asks
 * the visitor to sign in instead, and keeps the form (`eventDraft.ts`) for the dashboard to
 * pick up once they have.
 */
export default function GuestDashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [signInOpen, setSignInOpen] = useState(false)
  // A form that was kept before is filled in again: a visitor who pressed Back on the GitHub or
  // Google page, or reloaded this one, does not start over.
  const [draft] = useState(readEventDraft)

  // Someone who is signed in has the real thing.
  if (user) return <Navigate to={DASHBOARD_PATH} replace />

  if (user === undefined) {
    // Still finding out. Showing the form now would flash it at signed-in users.
    return (
      <main className="grid min-h-screen place-items-center bg-background">
        <div role="status" aria-label="Checking whether you are signed in">
          <div className="size-6 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none" />
        </div>
      </main>
    )
  }

  const keepForSignIn = async (event: EventData, image: File | null) => {
    await saveEventDraft(event, image)
    setSignInOpen(true)
  }

  return (
    <div className="flex min-h-screen bg-[#f5f6ff] text-slate-900">
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <DashboardBanner subtitle="You are trying EventAI as a guest. Set up an event, then sign in to save it.">
          <Link
            to="/"
            className="mb-4 inline-flex items-center gap-2 rounded-lg bg-white/20 px-3 py-2 text-sm font-semibold transition hover:bg-white/30"
          >
            <ArrowLeft size={16} />
            Back to home
          </Link>
        </DashboardBanner>

        <CreateEvent
          draft={draft ?? undefined}
          signedOut
          onSave={keepForSignIn}
          onCancel={() => {
            discardEventDraft()
            navigate('/')
          }}
        />
      </main>

      <SignInDialog
        open={signInOpen}
        onOpenChange={setSignInOpen}
        returnTo={DASHBOARD_PATH}
        description="Sign in with your GitHub or Google account to save your event. Everything you filled in will be waiting for you."
      />
    </div>
  )
}
