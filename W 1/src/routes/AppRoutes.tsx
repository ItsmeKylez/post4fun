import { Route, Routes } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { ConnectedPagesPage } from '../pages/ConnectedPagesPage'
import { CreatePostPage } from '../pages/CreatePostPage'
import { DashboardPage } from '../pages/DashboardPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { PhotoCarouselPage } from '../pages/PhotoCarouselPage'
import { PublishedPage } from '../pages/PublishedPage'
import { ScheduledPage } from '../pages/ScheduledPage'
import { SettingsPage } from '../pages/SettingsPage'
import { VideoCarouselPage } from '../pages/VideoCarouselPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="create" element={<CreatePostPage />} />
        <Route path="create/photo-carousel" element={<PhotoCarouselPage />} />
        <Route path="create/video-carousel" element={<VideoCarouselPage />} />
        <Route path="scheduled" element={<ScheduledPage />} />
        <Route path="published" element={<PublishedPage />} />
        <Route path="pages" element={<ConnectedPagesPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
