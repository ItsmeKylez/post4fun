import { CheckCircle2, Link2, Loader2, RefreshCw, TriangleAlert, Unplug } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, type MetaStatusDto } from '../lib/api'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'

const REASONS: Record<string, string> = {
  denied: 'Facebook authorization was cancelled. Nothing was connected.',
  invalid_state: 'The sign-in attempt expired or was not started here. Please try connecting again.',
  no_code: 'Facebook did not return an authorization code. Please try again.',
  meta_error: 'Facebook reported an error during authorization. Please try again.',
  exchange_failed: 'Could not complete the connection with Meta. Check the server log and your Meta app settings, then try again.',
}

type Notice = { tone: 'ok' | 'error'; text: string }

export function ConnectedPagesPage() {
  const [status, setStatus] = useState<MetaStatusDto | null>(null)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [params, setParams] = useSearchParams()

  const load = useCallback(async () => {
    try {
      setStatus(await api.metaStatus())
      setLoadError('')
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load Meta status.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Result of the Facebook redirect (?meta=connected | ?meta=error&reason=...). Show once, then clean the URL.
  useEffect(() => {
    const result = params.get('meta')
    if (!result) return
    if (result === 'connected') setNotice({ tone: 'ok', text: 'Connected to Meta. Choose which Pages to enable below.' })
    else setNotice({ tone: 'error', text: REASONS[params.get('reason') ?? ''] ?? 'Could not connect to Meta.' })
    setParams({}, { replace: true })
  }, [params, setParams])

  async function run(label: string, action: () => Promise<void>) {
    if (busy) return
    setBusy(label)
    setNotice(null)
    try {
      await action()
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : 'Something went wrong.' })
    } finally {
      setBusy('')
    }
  }

  const connect = () =>
    run('connect', async () => {
      const { url } = await api.metaConnect()
      window.location.assign(url)
    })
  const refresh = () => run('refresh', async () => setStatus(await api.metaRefresh()))
  const disconnect = () => {
    if (!window.confirm('Disconnect from Meta? Saved Page logins are deleted from this app; you can reconnect any time.')) return
    return run('disconnect', async () => {
      setStatus(await api.metaDisconnect())
      setNotice({ tone: 'ok', text: 'Disconnected from Meta.' })
    })
  }
  const toggle = (pageId: string, enabled: boolean) =>
    run(`page-${pageId}`, async () => setStatus(await api.metaSetPageEnabled(pageId, enabled)))

  const connected = status?.connected === true
  const missing = status?.missingPermissions ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Connected pages"
        description="Authorize with Meta and choose the Facebook Pages this workspace may publish to."
        badge={
          status && (
            <Badge tone={connected ? 'accent' : 'neutral'}>{connected ? 'Connected' : status.configured ? 'Not connected' : 'Not configured'}</Badge>
          )
        }
        actions={
          connected ? (
            <>
              <Button variant="secondary" onClick={refresh} disabled={Boolean(busy)}>
                {busy === 'refresh' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />} Refresh Pages
              </Button>
              <Button variant="ghost" onClick={disconnect} disabled={Boolean(busy)}>
                <Unplug className="size-4" aria-hidden /> Disconnect
              </Button>
            </>
          ) : undefined
        }
      />

      {notice && (
        <p
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            notice.tone === 'ok' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'
          }`}
        >
          {notice.tone === 'ok' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {notice.text}
        </p>
      )}
      {loadError && <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">{loadError}</p>}

      {!status && !loadError && (
        <section className="panel flex items-center justify-center gap-2 px-6 py-14 text-sm text-slate-400">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading…
        </section>
      )}

      {status && !status.configured && (
        <section className="panel">
          <EmptyState
            icon={Link2}
            title="Meta isn't configured on this server"
            description="Set META_APP_ID, META_APP_SECRET, META_REDIRECT_URI and TOKEN_ENCRYPTION_KEY as environment variables (never in the repo), then redeploy. See docs/META_APP_SETUP.md."
          />
        </section>
      )}

      {status?.configured && !connected && (
        <section className="panel">
          <EmptyState
            icon={Link2}
            title="Not connected to Meta"
            description="You'll sign in on Facebook and approve access to your Pages. Tokens are stored encrypted on the server and never sent to your browser."
            action={
              <Button onClick={connect} disabled={Boolean(busy)}>
                {busy === 'connect' && <Loader2 className="size-4 animate-spin" aria-hidden />} Connect with Facebook
              </Button>
            }
          />
        </section>
      )}

      {connected && status && (
        <>
          <section className="panel space-y-2 px-6 py-5 text-sm text-slate-300">
            <p>
              Signed in to Meta as <span className="font-medium text-white">{status.user?.name || status.user?.id}</span>
              {status.tokenExpiresAt ? <> · login valid until {new Date(status.tokenExpiresAt).toLocaleDateString()}</> : null}
            </p>
            {missing.length > 0 ? (
              <p className="flex items-start gap-2 text-amber-200">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Permissions not granted: {missing.join(', ')}. Publishing will not work until they are approved — use Disconnect, then connect again and
                  accept every permission.
                </span>
              </p>
            ) : (
              <p className="text-slate-400">All required permissions granted: {(status.grantedPermissions ?? []).join(', ')}.</p>
            )}
          </section>

          <section className="panel divide-y divide-slate-400/10">
            {status.pages.length === 0 ? (
              <EmptyState
                compact
                icon={Link2}
                title="No Pages returned"
                description="Meta returned no Pages for this account. You need a role on a Page with permission to create content. Press Refresh Pages after fixing that."
              />
            ) : (
              status.pages.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">{p.name}</p>
                    <p className="text-xs text-slate-500">
                      {p.category || 'Page'} · ID {p.id}
                    </p>
                    {!p.canCreateContent && <p className="mt-1 text-xs text-amber-300">Your account can't create content on this Page, so it can't be enabled.</p>}
                  </div>
                  <Button
                    variant={p.enabled ? 'primary' : 'secondary'}
                    onClick={() => toggle(p.id, !p.enabled)}
                    disabled={Boolean(busy) || (!p.canCreateContent && !p.enabled)}
                    aria-pressed={p.enabled}
                  >
                    {busy === `page-${p.id}` && <Loader2 className="size-4 animate-spin" aria-hidden />}
                    {p.enabled ? 'Enabled for publishing' : 'Enable'}
                  </Button>
                </div>
              ))
            )}
          </section>
          <p className="text-xs text-slate-500">Enabling a Page only selects it as a target. Nothing is published to Facebook yet.</p>
        </>
      )}
    </div>
  )
}
