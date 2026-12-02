import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  action?: ReactNode
  /** Smaller variant for use inside cards. */
  compact?: boolean
}

export function EmptyState({ icon: Icon, title, description, action, compact = false }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center text-center ${compact ? 'px-4 py-8' : 'px-6 py-14'}`}>
      <div className="relative mb-4">
        <div className="absolute inset-0 -z-10 rounded-2xl bg-accent-400/20 blur-xl" aria-hidden />
        <div className="flex size-12 items-center justify-center rounded-2xl border border-accent-400/25 bg-ink-800 text-accent-300">
          <Icon className="size-5" strokeWidth={1.75} aria-hidden />
        </div>
      </div>
      <h3 className="text-base font-semibold text-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-6 text-slate-400">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
