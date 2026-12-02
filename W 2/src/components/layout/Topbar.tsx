import { Bell, ChevronRight, LogOut, Menu, Settings, User } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { routeTitles } from '../../lib/navigation'
import { useDismiss } from '../../lib/useDismiss'
import { Badge } from '../ui/Badge'

interface TopbarProps {
  onOpenMobileNav: () => void
}

function Breadcrumbs() {
  const { pathname } = useLocation()
  const trail = routeTitles[pathname] ?? ['Not found']

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-1.5 text-sm">
        {trail.length > 1 || pathname !== '/' ? (
          <li className="hidden items-center gap-1.5 sm:flex">
            <Link to="/" className="text-slate-500 transition-colors hover:text-slate-200">
              Home
            </Link>
            <ChevronRight className="size-3.5 text-slate-600" aria-hidden />
          </li>
        ) : null}
        {trail.map((crumb, index) => {
          const isLast = index === trail.length - 1
          return (
            <li
              key={crumb}
              className={`items-center gap-1.5 ${isLast ? 'flex min-w-0' : 'hidden sm:flex'}`}
              aria-current={isLast ? 'page' : undefined}
            >
              <span className={`truncate ${isLast ? 'font-medium text-white' : 'text-slate-500'}`}>{crumb}</span>
              {!isLast && <ChevronRight className="size-3.5 text-slate-600" aria-hidden />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function NotificationsMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        aria-expanded={open}
        aria-haspopup="true"
        className="flex size-10 items-center justify-center rounded-xl border border-slate-400/15 bg-white/[0.03] text-slate-300 transition-colors hover:border-accent-400/35 hover:text-white"
      >
        <Bell className="size-[18px]" aria-hidden />
      </button>
      {open && (
        <div className="panel absolute right-0 top-12 z-40 w-72 max-w-[calc(100vw-2rem)] bg-ink-850 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-white">Notifications</p>
            <Badge tone="warning">Placeholder</Badge>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            You have no notifications. Notifications are not implemented yet and will arrive in a later milestone.
          </p>
        </div>
      )}
    </div>
  )
}

function ProfileMenu() {
  const { authDisabled, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Profile menu"
        aria-expanded={open}
        aria-haspopup="true"
        className="flex h-10 items-center gap-2 rounded-xl border border-slate-400/15 bg-white/[0.03] pl-1.5 pr-2.5 transition-colors hover:border-accent-400/35"
      >
        <span className="flex size-7 items-center justify-center rounded-lg bg-ink-700 text-slate-300">
          <User className="size-4" aria-hidden />
        </span>
        <span className="hidden text-sm text-slate-200 sm:inline">Admin</span>
      </button>
      {open && (
        <div className="panel absolute right-0 top-12 z-40 w-64 max-w-[calc(100vw-2rem)] bg-ink-850 p-2">
          <div className="px-3 py-2.5">
            <p className="text-sm font-medium text-white">Admin</p>
            <p className="text-xs text-slate-500">
              {authDisabled ? 'Local development · login disabled' : 'Signed in · single shared account'}
            </p>
          </div>
          <div className="my-1 h-px bg-slate-400/10" />
          <Link
            to="/settings"
            onClick={close}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <Settings className="size-4" aria-hidden /> Settings
          </Link>
          <button
            type="button"
            disabled={authDisabled}
            onClick={() => void logout()}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:text-slate-600 disabled:hover:bg-transparent"
          >
            <LogOut className="size-4" aria-hidden /> Sign out
            {authDisabled && <span className="ml-auto text-[10px] uppercase tracking-wide">N/A</span>}
          </button>
        </div>
      )}
    </div>
  )
}

export function Topbar({ onOpenMobileNav }: TopbarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-400/10 bg-ink-950/70 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onOpenMobileNav}
        aria-label="Open navigation menu"
        className="flex size-10 items-center justify-center rounded-xl border border-slate-400/15 bg-white/[0.03] text-slate-300 transition-colors hover:text-white lg:hidden"
      >
        <Menu className="size-5" aria-hidden />
      </button>

      <div className="min-w-0 flex-1">
        <Breadcrumbs />
      </div>

      <div className="flex items-center gap-2">
        <NotificationsMenu />
        <ProfileMenu />
      </div>
    </header>
  )
}
