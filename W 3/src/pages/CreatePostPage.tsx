import { Badge } from '../components/ui/Badge'
import { CreateOptionCard } from '../components/dashboard/CreateOptionCard'
import { PageHeader } from '../components/ui/PageHeader'

export function CreatePostPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Create post"
        description="Choose the type of carousel you want to build."
        badge={<Badge tone="warning">Composers not yet implemented</Badge>}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <CreateOptionCard
          kind="photo"
          title="Photo Carousel PE"
          description="Create multi-image carousel posts for Facebook Pages."
          detail="Eventually you will be able to upload, organize, preview, and publish multiple photos."
          cta="Open Photo Carousel"
          to="/create/photo-carousel"
        />
        <CreateOptionCard
          kind="video"
          title="Video Carousel PE"
          description="Create multi-video carousel posts for Facebook Pages."
          detail="Eventually you will be able to create a multi-video carousel."
          cta="Open Video Carousel"
          to="/create/video-carousel"
        />
      </div>

      <p className="text-xs leading-5 text-slate-500">
        Support for publishing these exact formats through Meta's APIs has not been verified yet. It will be checked
        against Meta's official documentation before any publishing is built.
      </p>
    </div>
  )
}
