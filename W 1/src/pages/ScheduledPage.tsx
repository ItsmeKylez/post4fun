import { CalendarClock } from 'lucide-react'
import { PlaceholderPage } from '../components/ui/PlaceholderPage'

export function ScheduledPage() {
  return (
    <PlaceholderPage
      title="Scheduled posts"
      description="Posts queued to publish at a future time."
      icon={CalendarClock}
      stateTitle="Scheduling isn't built yet"
      stateDescription="There is no scheduler or backend in Phase 1, so no posts can be scheduled and this list will stay empty."
      planned={['View upcoming posts', 'Edit or cancel a schedule']}
    />
  )
}
