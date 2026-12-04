import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AuthContext, type User } from '@/lib/auth'

async function fetchCurrentUser(): Promise<User | null> {
  try {
    const response = await fetch('/api/auth/me')
    if (!response.ok) return null
    return ((await response.json()) as { user: User | null }).user
  } catch {
    // The server being unreachable should not break the page; show it as signed out.
    return null
  }
}

/**
 * Asks the server once who is signed in and shares the answer with every page through
 * `useAuth()`, so moving between the homepage and the dashboard does not ask again.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    void fetchCurrentUser().then((current) => {
      if (!cancelled) setUser(current)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      if (response.ok) setUser(null)
      return response.ok
    } catch {
      return false
    }
  }, [])

  const auth = useMemo(() => ({ user, logout }), [user, logout])
  return <AuthContext value={auth}>{children}</AuthContext>
}
