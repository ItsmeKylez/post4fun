import type { LucideIcon } from 'lucide-react'
import { ArrowLeft, Construction } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from './Badge'
import { Button } from './Button'
import { EmptyState } from './EmptyState'
import { PageHeader } from './PageHeader'

interface PlaceholderPageProps {
  title: string
  description: string
  icon: LucideIcon
  /** Heading of the empty state. */
  stateTitle: string
  /** Explains what will eventually live here. */
  stateDescription: string
  /** Optional list of what is planned (not built). */
  planned?: string[]
  backTo?: { to: string; label: string }
  extra?: ReactNode
}

/**
 * Shared layout for routes that exist in Phase 1 only as honest placeholders.
 * Nothing here simulates working functionality.
 */
export function PlaceholderPage({
  title,
  description,
  icon,
  stateTitle,
  stateDescription,
  planned,
  backTo,
  extra,
}: PlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        badge={
          <Badge tone="warning">
            <Construction className="size-3" aria-hidden /> Not yet implemented
          </Badge>
        }
        actions={
          backTo && (
            <Button to={backTo.to} variant="secondary">
              <ArrowLeft className="size-4" aria-hidden /> {backTo.label}
            </Button>
          )
        }
      />

      <section className="panel">
        <EmptyState icon={icon} title={stateTitle} description={stateDescription} />
        {planned && planned.length > 0 && (
          <div className="border-t border-slate-400/10 px-6 py-5">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Planned for a later milestone</p>
            <ul className="mt-3 grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
              {planned.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-2 size-1 shrink-0 rounded-full bg-accent-400/70" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      {extra}
    </div>
  )
}
