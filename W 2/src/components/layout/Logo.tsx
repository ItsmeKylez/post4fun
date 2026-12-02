interface LogoProps {
  showText?: boolean
}

export function Logo({ showText = true }: LogoProps) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-accent-400/30 bg-ink-800">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" aria-hidden>
          <defs>
            <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#22d3ee" />
              <stop offset="1" stopColor="#6d5efc" />
            </linearGradient>
          </defs>
          <rect x="3" y="5" width="12" height="14" rx="3" fill="url(#logo-g)" />
          <rect x="17" y="7" width="4" height="10" rx="2" fill="#22d3ee" opacity="0.45" />
        </svg>
      </div>
      {showText && (
        <div className="min-w-0 leading-tight">
          <p className="truncate text-sm font-semibold tracking-tight text-white">Carousel Studio</p>
          <p className="truncate text-[11px] text-slate-500">for Facebook Pages</p>
        </div>
      )}
    </div>
  )
}
