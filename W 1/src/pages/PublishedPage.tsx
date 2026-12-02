import { CircleCheck } from 'lucide-react'
import { PlaceholderPage } from '../components/ui/PlaceholderPage'

export function PublishedPage() {
  return (
    <PlaceholderPage
      title="Published posts"
      description="History of carousels published to your Pages."
      icon={CircleCheck}
      stateTitle="Nothing published yet"
      stateDescription="Publishing to Facebook isn't implemented in Phase 1, so no posts have been published from this app."
      planned={['Publish history per Page', 'Links to the live Facebook post']}
    />
  )
}
