import { Route, Routes } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { LoginPage } from '../pages/LoginPage'
import { AppShell } from '../components/layout/AppShell'
import { ConnectedPagesPage } from '../pages/ConnectedPagesPage'
import { CreatePostPage } from '../pages/CreatePostPage'
import { DashboardPage } from '../pages/DashboardPage'
import { FormatLabPage } from '../pages/FormatLabPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { PhotoCarouselPage } from '../pages/PhotoCarouselPage'
import { PublishedPage } from '../pages/PublishedPage'
import { ScheduledPage } from '../pages/ScheduledPage'
import { SettingsPage } from '../pages/SettingsPage'
import { VideoCarouselPage } from '../pages/VideoCarouselPage'

export function AppRoutes() {
  const { status, error, retry } = useAuth()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-400" role="status">
        Loading…
      </div>
    )
  }
  if (status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-sm text-slate-300">{error}</p>
        <button type="button" onClick={retry} className="rounded-xl border border-slate-400/20 px-4 py-2 text-sm text-slate-100">
          Try again
        </button>
      </div>
    )
  }
  // Rendered in place (not as a route) so a deep link survives signing in.
  if (status === 'anonymous') return <LoginPage />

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
        <Route path="format-lab" element={<FormatLabPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
