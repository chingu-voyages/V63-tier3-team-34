import { createContext, useContext } from 'react'

/** The logged-in user, as returned by GET /api/auth/me. */
export interface User {
  id: string
  email: string
  firstName: string
  lastName: string // '' when unknown
  avatarUrl: string | null
  createdAt: string
}

export interface Auth {
  /** `undefined` until the server has answered, then the user or `null`. */
  user: User | null | undefined
  /** Resolves to whether the session was ended. */
  logout: () => Promise<boolean>
}

/** Filled in by `<AuthProvider>` (components/auth/AuthProvider.tsx), which wraps the whole app. */
export const AuthContext = createContext<Auth | null>(null)

/**
 * Who is signed in. The session itself lives in an HttpOnly cookie that the browser sends on its
 * own, so there is no token to store here.
 */
export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth needs an <AuthProvider> above it')
  return auth
}

/** Where to send the browser to log in. `returnTo` is the client path to come back to. */
export const githubLoginUrl = (returnTo: string): string =>
  `/api/auth/github?returnTo=${encodeURIComponent(returnTo)}`

export const googleLoginUrl = (returnTo: string): string =>
  `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`
