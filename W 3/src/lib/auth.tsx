import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { api, setCsrfToken, setUnauthorizedHandler } from './api'
import type { SessionDto } from './api'

type Status = 'loading' | 'anonymous' | 'authenticated' | 'error'

interface AuthValue {
  status: Status
  /** Server runs on loopback without APP_PASSWORD (local development only). */
  authDisabled: boolean
  /** Set when status is 'error' (server unreachable). */
  error: string
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  retry: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')
  const [authDisabled, setAuthDisabled] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const apply = useCallback((s: SessionDto) => {
    setCsrfToken(s.csrfToken)
    setAuthDisabled(s.authDisabled)
    setStatus(s.authenticated ? 'authenticated' : 'anonymous')
  }, [])

  // Initial session check (and again when the user presses "Try again").
  useEffect(() => {
    let cancelled = false
    api
      .getSession()
      .then((s) => {
        if (!cancelled) apply(s)
      })
      .catch((e: unknown) => {
        if (cancelled) return
        setError(e instanceof Error ? e.message : 'Could not reach the server.')
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [apply, attempt])

  // Any 401 from the API (expired session) sends the user back to the login form.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCsrfToken('')
      setStatus('anonymous')
    })
    return () => setUnauthorizedHandler(null)
  }, [])

  const login = useCallback(
    async (username: string, password: string) => {
      apply(await api.login(username, password))
    },
    [apply],
  )

  const logout = useCallback(async () => {
    try {
      apply(await api.logout())
    } catch {
      // Even if the request failed, drop local state; the server session expires on its own.
      setCsrfToken('')
      setStatus('anonymous')
    }
  }, [apply])

  const retry = useCallback(() => {
    setStatus('loading')
    setAttempt((n) => n + 1)
  }, [])

  const value = useMemo<AuthValue>(
    () => ({ status, authDisabled, error, login, logout, retry }),
    [status, authDisabled, error, login, logout, retry],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
