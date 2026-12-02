import { CalendarClock, ChevronRight, Clapperboard, Images, Link2, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

interface QuickAction {
  label: string
  hint: string
  to: string
  icon: LucideIcon
}

const actions: QuickAction[] = [
  { label: 'Create Photo Carousel', hint: 'Local preview only · not publishable', to: '/create/photo-carousel', icon: Images },
  { label: 'Create Video Carousel', hint: 'Composer coming soon', to: '/create/video-carousel', icon: Clapperboard },
  { label: 'View Scheduled Posts', hint: 'Awaiting scheduling milestone', to: '/scheduled', icon: CalendarClock },
  { label: 'Connect Facebook Page', hint: 'Awaiting Meta integration', to: '/pages', icon: Link2 },
]

export function QuickActions() {
  return (
    <section aria-labelledby="quick-actions-heading" className="panel">
      <div className="border-b border-slate-400/10 px-5 py-4">
        <h2 id="quick-actions-heading" className="text-sm font-semibold text-slate-200">
          Quick actions
        </h2>
      </div>
      <ul className="p-2">
        {actions.map(({ label, hint, to, icon: Icon }) => (
          <li key={label}>
            <Link
              to={to}
              className="group flex items-center gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-white/[0.05]"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-400/15 bg-ink-800 text-accent-300">
                <Icon className="size-4" strokeWidth={1.85} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-100">{label}</span>
                <span className="block truncate text-xs text-slate-500">{hint}</span>
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-slate-600 transition-all group-hover:translate-x-0.5 group-hover:text-slate-300"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
