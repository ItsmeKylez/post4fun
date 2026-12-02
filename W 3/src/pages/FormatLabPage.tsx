import { FlaskConical, Loader2, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, type DraftSummary, type LabRun, type MetaStatusDto } from '../lib/api'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'

const field =
  'w-full rounded-xl border border-slate-400/20 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-accent-400/50 focus:outline-none'

function RunCard({ run }: { run: LabRun }) {
  return (
    <details className="panel px-5 py-4">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm text-white">
        <Badge tone={run.ok ? 'accent' : run.note ? 'neutral' : 'warning'}>{run.ok ? 'Accepted by Meta' : run.note ? 'Skipped' : 'Rejected / failed'}</Badge>
        <span className="font-medium">
          {run.test} · {run.title}
        </span>
        <span className="text-xs text-slate-500">
          {new Date(run.createdAt).toLocaleString()} · Page {run.pageId} · {run.mode}
        </span>
      </summary>
      <div className="mt-3 space-y-3 text-xs text-slate-300">
        {run.note && <p>{run.note}</p>}
        {run.subattachmentCount !== null && <p>Meta returned {run.subattachmentCount} sub-attachments for the created post.</p>}
        <p className="text-slate-400">{run.caveat}</p>
        <p>
          Cleanup:{' '}
          {run.cleanup.length === 0
            ? 'nothing to clean up'
            : run.cleanup.map((c) => `${c.kind} ${c.id} ${c.kept ? 'kept' : c.deleted ? 'deleted' : 'NOT deleted — remove it manually'}`).join('; ')}
        </p>
        <pre className="max-h-96 overflow-auto rounded-xl bg-ink-900 p-3 text-[11px] leading-5 text-slate-300">
          {JSON.stringify({ steps: run.steps, readback: run.readback }, null, 2)}
        </pre>
      </div>
    </details>
  )
}

export function FormatLabPage() {
  const [meta, setMeta] = useState<MetaStatusDto | null>(null)
  const [drafts, setDrafts] = useState<DraftSummary[]>([])
  const [tests, setTests] = useState<Record<string, string>>({})
  const [runs, setRuns] = useState<LabRun[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [pageId, setPageId] = useState('')
  const [test, setTest] = useState('T3')
  const [source, setSource] = useState<'draft' | 'urls'>('urls')
  const [draftId, setDraftId] = useState('')
  const [urls, setUrls] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [videoId, setVideoId] = useState('')
  const [mode, setMode] = useState<'unpublished' | 'published'>('unpublished')
  const [keep, setKeep] = useState(false)

  const load = useCallback(async () => {
    try {
      const [m, r] = await Promise.all([api.metaStatus(), api.labRuns().catch(() => ({ tests: {}, runs: [] as LabRun[] }))])
      setMeta(m)
      setTests(r.tests)
      setRuns(r.runs)
      setDrafts(await api.listDrafts().catch(() => []))
      const first = m.pages.find((p) => p.enabled)
      setPageId((cur) => cur || first?.id || '')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const enabledPages = meta?.pages.filter((p) => p.enabled) ?? []
  const needsImages = test !== 'T1'

  async function onRun() {
    if (busy) return
    const page = enabledPages.find((p) => p.id === pageId)
    const ok = window.confirm(
      `This will create ${mode === 'published' ? 'a PUBLIC' : 'an unpublished'} test post on the Facebook Page "${page?.name ?? pageId}"` +
        `${keep ? ' and KEEP it' : ' and delete it afterwards'}. Continue?`,
    )
    if (!ok) return
    setBusy(true)
    setError('')
    try {
      const imageUrls = urls.split('\n').map((u) => u.trim()).filter(Boolean)
      const run = await api.labRun({
        pageId,
        test,
        mode,
        keep,
        confirm: true,
        ...(needsImages ? (source === 'draft' ? { draftId } : { imageUrls }) : {}),
        ...(linkUrl.trim() ? { linkUrl: linkUrl.trim() } : {}),
        ...(test === 'T5' && videoId.trim() ? { videoId: videoId.trim() } : {}),
      })
      setRuns((prev) => [run, ...prev])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Run failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Format Lab"
        description="Find out which carousel formats Meta actually accepts for your Page, before any publishing is built. Each run records Meta's exact answer."
        badge={<Badge tone="warning">Experimental</Badge>}
      />
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
        </p>
      )}

      {meta && enabledPages.length === 0 && (
        <section className="panel">
          <EmptyState
            icon={FlaskConical}
            title="No Page enabled"
            description="Connect to Meta and enable at least one Page on the Connected Pages screen. Use a throwaway test Page."
            action={<Button to="/pages">Go to Connected Pages</Button>}
          />
        </section>
      )}

      {enabledPages.length > 0 && (
        <section className="panel space-y-4 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm text-slate-300">
              Page
              <select className={`${field} mt-1`} value={pageId} onChange={(e) => setPageId(e.target.value)}>
                {enabledPages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-slate-300">
              Test
              <select className={`${field} mt-1`} value={test} onChange={(e) => setTest(e.target.value)}>
                {Object.entries(tests).map(([id, title]) => (
                  <option key={id} value={id}>
                    {id} — {title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {needsImages && (
            <div className="space-y-3">
              <div className="flex gap-4 text-sm text-slate-300">
                <label className="flex items-center gap-2">
                  <input type="radio" checked={source === 'urls'} onChange={() => setSource('urls')} /> Public image URLs
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={source === 'draft'} onChange={() => setSource('draft')} /> Saved draft (needs bucket storage)
                </label>
              </div>
              {source === 'urls' ? (
                <textarea
                  className={`${field} min-h-24 font-mono text-xs`}
                  placeholder={'One public https image URL per line (2–5)'}
                  value={urls}
                  onChange={(e) => setUrls(e.target.value)}
                />
              ) : (
                <select className={field} value={draftId} onChange={(e) => setDraftId(e.target.value)}>
                  <option value="">Choose a draft with 2–5 saved images…</option>
                  {drafts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.caption || 'Untitled draft'} ({d.cardCount} cards)
                    </option>
                  ))}
                </select>
              )}
              {test !== 'T2' && (
                <input className={field} placeholder="Link URL used for cards without their own link (https://…)" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
              )}
            </div>
          )}
          {test === 'T5' && (
            <input className={field} placeholder="Numeric id of a video already uploaded to this Page (optional; without it T5 is skipped)" value={videoId} onChange={(e) => setVideoId(e.target.value)} />
          )}

          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-300">
            <label className="flex items-center gap-2">
              <input type="radio" checked={mode === 'unpublished'} onChange={() => setMode('unpublished')} /> Unpublished (hidden test post)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" checked={mode === 'published'} onChange={() => setMode('published')} /> Published (public on the Page)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep the post (inspect it in Facebook, delete it yourself)
            </label>
          </div>
          <Button onClick={onRun} disabled={busy || !pageId || (needsImages && source === 'draft' && !draftId)}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FlaskConical className="size-4" aria-hidden />} Run test
          </Button>
          <p className="text-xs text-slate-500">
            Runs create real content on your Page through Meta's API. Posts are deleted afterwards unless you choose Keep. Whether Facebook shows a swipeable carousel can only be judged by looking at a kept post.
          </p>
        </section>
      )}

      <section className="space-y-3">
        {runs.length === 0 ? <p className="text-sm text-slate-500">No runs yet.</p> : runs.map((r) => <RunCard key={r.id} run={r} />)}
      </section>
    </div>
  )
}
