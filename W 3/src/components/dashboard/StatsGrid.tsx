import { CalendarClock, CircleCheck, FilePen, Link2, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { Badge } from '../ui/Badge'

interface Stat {
  label: string
  icon: LucideIcon
  /** True only for stats backed by real local data. */
  live?: boolean
}

const stats: Stat[] = [
  { label: 'Total published posts', icon: CircleCheck, live: true },
  { label: 'Scheduled posts', icon: CalendarClock, live: true },
  { label: 'Connected Facebook Pages', icon: Link2, live: true },
  { label: 'Drafts', icon: FilePen, live: true },
]

/**
 * All four numbers come from the server. A value that cannot be loaded (server down, Meta not configured) renders an em dash.
 * "Published" counts jobs Facebook accepted (including unpublished test posts); nothing here was verified against real Facebook.
 */
export function StatsGrid() {
  const [draftCount, setDraftCount] = useState<number | null>(null)
  const [jobCounts, setJobCounts] = useState<Record<string, number> | null>(null)
  const [pageCount, setPageCount] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .listDrafts()
      .then((d) => !cancelled && setDraftCount(d.length))
      .catch(() => !cancelled && setDraftCount(null))
    api
      .publishJobs()
      .then((r) => !cancelled && setJobCounts(r.counts))
      .catch(() => !cancelled && setJobCounts(null))
    api
      .metaStatus()
      .then((m) => !cancelled && setPageCount(m.connected ? m.pages.filter((p) => p.enabled).length : null))
      .catch(() => !cancelled && setPageCount(null))
    return () => {
      cancelled = true
    }
  }, [])

  const values: Record<string, number | null> = {
    'Total published posts': jobCounts ? (jobCounts.succeeded ?? 0) : null,
    'Scheduled posts': jobCounts ? (jobCounts.scheduled ?? 0) : null,
    'Connected Facebook Pages': pageCount,
    Drafts: draftCount,
  }
  const hints: Record<string, string> = {
    'Total published posts': 'Jobs Facebook accepted',
    'Scheduled posts': 'Waiting for their time',
    'Connected Facebook Pages': 'Enabled for publishing',
    Drafts: 'Saved in the database',
  }
  return (
    <section aria-labelledby="stats-heading">
      <div className="mb-3 flex items-center gap-3">
        <h2 id="stats-heading" className="text-sm font-semibold text-slate-200">
          Overview
        </h2>
        <Badge tone="accent">Live from your server</Badge>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, icon: Icon, live }) => {
          const raw = live ? values[label] : null
          const value = raw !== null && raw !== undefined ? String(raw) : '—'
          const hint = value === '—' ? 'Not available (server not reachable, or Meta not connected)' : (hints[label] ?? '')
          return (
            <div key={label} className="panel p-4">
              <div className="flex items-center justify-between">
                <p className="text-[13px] text-slate-400">{label}</p>
                <Icon className="size-4 text-slate-500" strokeWidth={1.85} aria-hidden />
              </div>
              <p
                className={`mt-3 text-3xl font-semibold tracking-tight ${value === '—' ? 'text-slate-300' : 'text-white'}`}
                aria-label={value === '—' ? 'No data available' : undefined}
              >
                {value}
              </p>
              <p className="mt-1 text-xs text-slate-500">{hint}</p>
            </div>
          )
        })}
      </div>
    </section>
  )
}
