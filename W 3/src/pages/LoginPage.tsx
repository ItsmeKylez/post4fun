import { useState } from 'react'
import type { FormEvent } from 'react'
import { Logo } from '../components/layout/Logo'
import { Button } from '../components/ui/Button'
import { ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'

const field =
  'w-full rounded-xl border border-slate-400/20 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-accent-400/50 focus:outline-none'

export function LoginPage() {
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await login(username, password)
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError('Too many failed attempts. Please wait 15 minutes and try again.')
      else setError(err instanceof Error ? err.message : 'Sign in failed.')
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4">
      <div className="app-backdrop" aria-hidden />
      <form onSubmit={onSubmit} className="panel relative z-10 w-full max-w-sm space-y-4 bg-ink-850 p-6">
        <Logo />
        <h1 className="text-lg font-semibold text-white">Sign in</h1>
        <label className="block text-sm text-slate-300">
          Username
          <input
            className={`${field} mt-1`}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
        </label>
        <label className="block text-sm text-slate-300">
          Password
          <input
            className={`${field} mt-1`}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-rose-300">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </div>
  )
}
