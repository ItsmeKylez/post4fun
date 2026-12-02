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
  { label: 'Total published posts', icon: CircleCheck },
  { label: 'Scheduled posts', icon: CalendarClock },
  { label: 'Connected Facebook Pages', icon: Link2 },
  { label: 'Drafts', icon: FilePen, live: true },
]

/**
 * Only "Drafts" is backed by real data (the local drafts server). Everything else
 * renders an em dash: publishing, scheduling and Page connections do not exist yet.
 * If the drafts server is unreachable, Drafts also falls back to an em dash.
 */
export function StatsGrid() {
  const [draftCount, setDraftCount] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .listDrafts()
      .then((d) => !cancelled && setDraftCount(d.length))
      .catch(() => !cancelled && setDraftCount(null))
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section aria-labelledby="stats-heading">
      <div className="mb-3 flex items-center gap-3">
        <h2 id="stats-heading" className="text-sm font-semibold text-slate-200">
          Overview
        </h2>
        <Badge tone="warning">Only drafts are live · others are placeholders</Badge>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, icon: Icon, live }) => {
          const value = live && draftCount !== null ? String(draftCount) : '—'
          const hint = !live
            ? 'Available after Meta integration'
            : draftCount !== null
              ? 'Saved on this machine'
              : 'Start the drafts server to see this'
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
