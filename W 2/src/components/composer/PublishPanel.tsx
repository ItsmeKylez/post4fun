import { Loader2, Send, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type MetaPageDto, type PublishFormat, type PublishVisibility } from '../../lib/api'
import { Button } from '../ui/Button'

interface PublishPanelProps {
  /** Saved draft id; publishing always uses the SAVED draft, so unsaved edits are not published. */
  draftId: string | null
  dirty: boolean
  /** Cards/links/photos pass the local checks. */
  ready: boolean
  cardCount: number
}

const FORMAT_HELP: Record<PublishFormat, string> = {
  link_carousel: 'Swipeable cards that each link to a URL (2–5 cards). Facebook may or may not accept this for ordinary Page posts: untested until you run it.',
  photo_grid: 'A normal multi-photo post (a grid, not swipeable), 2–10 photos, needs a caption.',
}

/** Publish controls. Nothing here is verified against the real Facebook API yet. */
export function PublishPanel({ draftId, dirty, ready, cardCount }: PublishPanelProps) {
  const [pages, setPages] = useState<MetaPageDto[] | null>(null)
  const [metaOk, setMetaOk] = useState(true)
  const [pageId, setPageId] = useState('')
  const [format, setFormat] = useState<PublishFormat>('link_carousel')
  const [visibility, setVisibility] = useState<PublishVisibility>('unpublished')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    let alive = true
    api
      .metaStatus()
      .then((s) => {
        if (!alive) return
        const usable = s.pages.filter((p) => p.enabled && p.canCreateContent)
        setMetaOk(s.configured && s.connected)
        setPages(usable)
        setPageId((cur) => cur || usable[0]?.id || '')
      })
      .catch(() => {
        if (alive) setMetaOk(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const live = visibility === 'published'
  const blocked = !draftId || dirty || !ready || !pageId || (live && !confirmed)

  async function submit() {
    if (!draftId || blocked || busy) return
    setBusy(true)
    setMsg(null)
    try {
      await api.publish({ draftId, pageId, format, visibility, confirm: true })
      setConfirmed(false)
      setMsg({ tone: 'ok', text: 'Queued. Follow its status under Published posts.' })
    } catch (e) {
      setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not start publishing.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel space-y-3 p-4" aria-label="Publish to Facebook">
      <h2 className="text-sm font-semibold text-slate-200">Publish to Facebook</h2>
      {!metaOk || (pages !== null && pages.length === 0) ? (
        <p className="text-sm text-slate-400">
          No Page is ready. <Link to="/pages" className="text-accent-300 underline">Connect Facebook and enable a Page</Link> first.
        </p>
      ) : pages === null ? (
        <p className="text-sm text-slate-500">Loading Pages…</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-slate-400">
              Page
              <select value={pageId} onChange={(e) => setPageId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-400/15 bg-ink-900/70 px-2 py-2 text-sm text-slate-100">
                {pages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Format
              <select value={format} onChange={(e) => setFormat(e.target.value as PublishFormat)} className="mt-1 w-full rounded-lg border border-slate-400/15 bg-ink-900/70 px-2 py-2 text-sm text-slate-100">
                <option value="link_carousel">Link carousel</option>
                <option value="photo_grid">Photo grid</option>
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Visibility
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as PublishVisibility)} className="mt-1 w-full rounded-lg border border-slate-400/15 bg-ink-900/70 px-2 py-2 text-sm text-slate-100">
                <option value="unpublished">Unpublished (safe test)</option>
                <option value="published">Publish live now</option>
              </select>
            </label>
          </div>
          <p className="text-xs text-slate-500">{FORMAT_HELP[format]}</p>
          {live && (
            <label className="flex items-start gap-2 text-sm text-amber-200">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
              <span>I understand this posts {cardCount} photo{cardCount === 1 ? '' : 's'} publicly to the selected Facebook Page.</span>
            </label>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void submit()} disabled={blocked || busy}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
              {live ? 'Publish now' : 'Create unpublished post'}
            </Button>
            <span className="text-xs text-slate-500">
              {!draftId ? 'Save the draft first.' : dirty ? 'Save your changes first: only the saved draft is published.' : !ready ? 'Fix the issues above first.' : ''}
            </span>
          </div>
        </>
      )}
      {msg && (
        <p role={msg.tone === 'error' ? 'alert' : 'status'} className={`flex gap-2 text-sm ${msg.tone === 'error' ? 'text-red-300' : 'text-emerald-300'}`}>
          {msg.tone === 'error' && <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
          <span>
            {msg.text}{' '}
            {msg.tone === 'ok' && (
              <Link to="/published" className="underline">
                View status
              </Link>
            )}
          </span>
        </p>
      )}
    </section>
  )
}
