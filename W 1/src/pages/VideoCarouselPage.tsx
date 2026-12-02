import { Clapperboard } from 'lucide-react'
import { PlaceholderPage } from '../components/ui/PlaceholderPage'

export function VideoCarouselPage() {
  return (
    <PlaceholderPage
      title="Video Carousel PE"
      description="Composer for multi-video carousel posts for Facebook Pages."
      icon={Clapperboard}
      stateTitle="The video composer isn't built yet"
      stateDescription="This route is a placeholder. Building a multi-video carousel will be added in a later milestone, after Meta's API support for it has been verified. Nothing here can be saved or published."
      planned={['Add multiple videos', 'Order and preview cards', 'Check against Meta API requirements', 'Publish to an authorized Page']}
      backTo={{ to: '/create', label: 'Back to Create Post' }}
    />
  )
}
