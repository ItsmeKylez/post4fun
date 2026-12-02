import { CircleCheck, ExternalLink, Loader2, RotateCcw, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, type PublishJobDto, type PublishStatus } from '../lib/api'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'

const STATUS: Record<PublishStatus, { label: string; tone: 'neutral' | 'accent' | 'warning' | 'success' | 'danger' }> = {
  scheduled: { label: 'Scheduled', tone: 'accent' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  queued: { label: 'Queued', tone: 'neutral' },
  running: { label: 'Publishing…', tone: 'accent' },
  succeeded: { label: 'Succeeded', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  unknown: { label: 'Outcome unknown', tone: 'warning' },
}

/** Publishing history. Jobs are processed by the server's background worker; this page polls while any job is active. */
export function PublishedPage() {
  const [jobs, setJobs] = useState<PublishJobDto[] | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')

  const load = useCallback(async () => {
    try {
      setJobs((await api.publishJobs()).jobs)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load publishing history.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const active = jobs?.some((j) => j.status === 'scheduled' || j.status === 'queued' || j.status === 'running') ?? false
  useEffect(() => {
    if (!active) return
    const t = window.setInterval(() => void load(), 3000)
    return () => window.clearInterval(t)
  }, [active, load])

  async function retry(job: PublishJobDto) {
    if (busyId) return
    const unknown = job.status === 'unknown'
    if (unknown && !window.confirm('Facebook may already have published this post. Check your Page first. Publish again anyway (this could create a duplicate)?')) return
    setBusyId(job.id)
    try {
      await api.publishRetry(job.id, unknown)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not retry.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Published posts" description="History of every publish attempt, with Facebook's exact error when one fails." />
      {error && (
        <p role="alert" className="flex gap-2 rounded-xl border border-red-400/25 bg-red-400/[0.06] p-3 text-sm text-red-200">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
        </p>
      )}
      {jobs === null && !error ? (
        <p className="text-sm text-slate-500" role="status">
          Loading…
        </p>
      ) : jobs && jobs.length === 0 ? (
        <EmptyState icon={CircleCheck} title="Nothing published yet" description="Save a photo carousel draft, then use “Publish to Facebook” in the composer." />
      ) : (
        <ul className="space-y-3">
          {jobs?.map((j) => {
            const st = STATUS[j.status]
            return (
              <li key={j.id} className="panel space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={st.tone}>
                    {j.status === 'running' && <Loader2 className="size-3 animate-spin" aria-hidden />} {st.label}
                  </Badge>
                  <Badge>{j.visibility === 'published' ? 'Live' : 'Unpublished'}</Badge>
                  <span className="text-sm font-medium text-slate-200">{j.pageName || j.pageId}</span>
                  <span className="text-xs text-slate-500">
                    {j.formatTitle} · {j.cardCount} cards · {j.scheduledFor ? `scheduled for ${new Date(j.scheduledFor).toLocaleString()}` : new Date(j.createdAt).toLocaleString()}
                  </span>
                </div>
                {j.caption && <p className="truncate text-sm text-slate-400">{j.caption}</p>}
                {j.status === 'succeeded' && (
                  <p className="text-sm text-emerald-300">
                    Facebook created post {j.fbPostId}.{' '}
                    {j.permalink && (
                      <a href={j.permalink.replace(/\?…$/, '')} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">
                        Open on Facebook <ExternalLink className="size-3" aria-hidden />
                      </a>
                    )}
                  </p>
                )}
                {j.error && (
                  <div className="space-y-1 rounded-lg border border-slate-400/10 bg-black/20 p-3 text-xs text-slate-300">
                    <p className="text-sm text-slate-200">{j.error.message}</p>
                    {j.error.hint && <p className="text-amber-200">{j.error.hint}</p>}
                    <p className="text-slate-500">
                      {j.error.code !== undefined && `code ${j.error.code}`}
                      {j.error.subcode !== undefined && ` · subcode ${j.error.subcode}`}
                      {j.error.traceId && ` · trace ${j.error.traceId}`}
                    </p>
                  </div>
                )}
                {(j.status === 'failed' || j.status === 'unknown') && (
                  <Button variant="secondary" onClick={() => void retry(j)} disabled={busyId === j.id}>
                    <RotateCcw className="size-4" aria-hidden /> {j.status === 'unknown' ? 'Retry (check Page first)' : 'Retry'}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
