import { Activity } from 'lucide-react'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'

export function RecentActivity() {
  return (
    <section aria-labelledby="activity-heading" className="panel flex flex-col">
      <div className="flex items-center justify-between border-b border-slate-400/10 px-5 py-4">
        <h2 id="activity-heading" className="text-sm font-semibold text-slate-200">
          Recent activity
        </h2>
      </div>
      <EmptyState
        compact
        icon={Activity}
        title="No activity yet"
        description="Drafts, scheduled posts, and published carousels will appear here once creating and publishing are built."
        action={
          <Button to="/create" variant="secondary">
            Browse post types
          </Button>
        }
      />
    </section>
  )
}
