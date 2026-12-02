import {
  CalendarClock,
  CircleCheck,
  Clapperboard,
  FlaskConical,
  Images,
  LayoutDashboard,
  Link2,
  Settings,
  SquarePlus,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  label: string
  to: string
  icon: LucideIcon
  /** Match the path exactly (so `/create` is not active on `/create/photo-carousel`). */
  end?: boolean
  /** False for routes that exist only as Phase 1 placeholders. */
  implemented: boolean
  /** Optional badge text for partially built routes (defaults to "Soon"). */
  badge?: string
}

export const navItems: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, end: true, implemented: true },
  { label: 'Create Post', to: '/create', icon: SquarePlus, end: true, implemented: true },
  { label: 'Photo Carousel', to: '/create/photo-carousel', icon: Images, implemented: false, badge: 'Preview' },
  { label: 'Video Carousel', to: '/create/video-carousel', icon: Clapperboard, implemented: false },
  { label: 'Scheduled Posts', to: '/scheduled', icon: CalendarClock, implemented: false },
  { label: 'Published Posts', to: '/published', icon: CircleCheck, implemented: false },
  { label: 'Connected Pages', to: '/pages', icon: Link2, implemented: true },
  { label: 'Format Lab', to: '/format-lab', icon: FlaskConical, implemented: true, badge: 'Test' },
  { label: 'Settings', to: '/settings', icon: Settings, implemented: false },
]

/** Breadcrumb trail per route, used by the topbar. */
export const routeTitles: Record<string, string[]> = {
  '/': ['Dashboard'],
  '/create': ['Create Post'],
  '/create/photo-carousel': ['Create Post', 'Photo Carousel PE'],
  '/create/video-carousel': ['Create Post', 'Video Carousel PE'],
  '/scheduled': ['Scheduled Posts'],
  '/published': ['Published Posts'],
  '/pages': ['Connected Pages'],
  '/format-lab': ['Format Lab'],
  '/settings': ['Settings'],
}
