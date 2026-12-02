import { CreateOptionCard } from '../components/dashboard/CreateOptionCard'
import { QuickActions } from '../components/dashboard/QuickActions'
import { RecentActivity } from '../components/dashboard/RecentActivity'
import { StatsGrid } from '../components/dashboard/StatsGrid'
import { WelcomeSection } from '../components/dashboard/WelcomeSection'

export function DashboardPage() {
  return (
    <div className="space-y-8">
      <WelcomeSection />

      <section aria-label="Create a carousel post" className="grid gap-4 md:grid-cols-2">
        <CreateOptionCard
          kind="photo"
          title="Photo Carousel PE"
          description="Create multi-image carousel posts for Facebook Pages."
          cta="Create Photo Carousel"
          to="/create/photo-carousel"
        />
        <CreateOptionCard
          kind="video"
          title="Video Carousel PE"
          description="Create multi-video carousel posts for Facebook Pages."
          cta="Create Video Carousel"
          to="/create/video-carousel"
        />
      </section>

      <StatsGrid />

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <RecentActivity />
        </div>
        <div className="lg:col-span-2">
          <QuickActions />
        </div>
      </div>
    </div>
  )
}
