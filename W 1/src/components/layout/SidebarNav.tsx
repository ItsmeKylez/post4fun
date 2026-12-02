import { NavLink } from 'react-router-dom'
import { navItems } from '../../lib/navigation'

interface SidebarNavProps {
  collapsed?: boolean
  onNavigate?: () => void
}

export function SidebarNav({ collapsed = false, onNavigate }: SidebarNavProps) {
  return (
    <nav aria-label="Primary" className="flex flex-col gap-1">
      {navItems.map(({ label, to, icon: Icon, end, implemented, badge }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          title={collapsed ? (implemented ? label : `${label} (not yet implemented)`) : undefined}
          className={({ isActive }) =>
            `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-200 ${
              collapsed ? 'justify-center' : ''
            } ${
              isActive
                ? 'bg-accent-400/10 text-white ring-1 ring-inset ring-accent-400/25'
                : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span
                  className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent-400"
                  aria-hidden
                />
              )}
              <Icon
                className={`size-[18px] shrink-0 transition-colors ${
                  isActive ? 'text-accent-300' : 'text-slate-500 group-hover:text-slate-300'
                }`}
                strokeWidth={1.85}
                aria-hidden
              />
              {!collapsed && <span className="truncate">{label}</span>}
              {!collapsed && !implemented && (
                <span className="ml-auto rounded-full border border-slate-500/25 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-slate-500">
                  {badge ?? 'Soon'}
                </span>
              )}
              {collapsed && !implemented && (
                <span className="absolute right-2 top-2 size-1.5 rounded-full bg-amber-400/70" aria-hidden />
              )}
              {collapsed && <span className="sr-only">{label}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
