import { CalendarClock, Loader2, TriangleAlert, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, type PublishJobDto } from '../lib/api'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'

/** Upcoming scheduled posts. The server's background worker publishes each one at its time (the server must be running then). */
export function ScheduledPage() {
  const [jobs, setJobs] = useState<PublishJobDto[] | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')

  const load = useCallback(async () => {
    try {
      const all = (await api.publishJobs()).jobs
      setJobs(all.filter((j) => j.status === 'scheduled').sort((a, b) => (a.scheduledFor ?? '').localeCompare(b.scheduledFor ?? '')))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load scheduled posts.')
    }
  }, [])

  useEffect(() => {
    void load()
    const t = window.setInterval(() => void load(), 15000)
    return () => window.clearInterval(t)
  }, [load])

  async function cancel(job: PublishJobDto) {
    if (busyId || !window.confirm('Cancel this scheduled post? It will not be published.')) return
    setBusyId(job.id)
    try {
      await api.publishCancel(job.id)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel.')
      await load()
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scheduled posts"
        description="Posts this app will publish at the chosen time. To change one, cancel it and schedule the draft again."
      />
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
        <EmptyState icon={CalendarClock} title="Nothing scheduled" description="Choose “Schedule for later” in the Publish panel of a saved draft." />
      ) : (
        <ul className="space-y-3">
          {jobs?.map((j) => (
            <li key={j.id} className="panel flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">{j.scheduledFor ? new Date(j.scheduledFor).toLocaleString() : 'Scheduled'}</Badge>
                  <span className="text-sm font-medium text-slate-200">{j.pageName || j.pageId}</span>
                  <span className="text-xs text-slate-500">
                    {j.formatTitle} · {j.cardCount} cards
                  </span>
                </div>
                {j.caption && <p className="truncate text-sm text-slate-400">{j.caption}</p>}
              </div>
              <Button variant="secondary" onClick={() => void cancel(j)} disabled={busyId === j.id}>
                {busyId === j.id ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <X className="size-4" aria-hidden />} Cancel
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
