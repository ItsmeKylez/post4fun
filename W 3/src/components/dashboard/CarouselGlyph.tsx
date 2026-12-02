interface CarouselGlyphProps {
  kind: 'photo' | 'video'
  className?: string
}

/**
 * Abstract illustration of three carousel cards. Decorative only; it does not
 * depict any real post content.
 */
export function CarouselGlyph({ kind, className = '' }: CarouselGlyphProps) {
  const id = `glyph-${kind}`
  return (
    <svg viewBox="0 0 160 96" className={className} fill="none" aria-hidden>
      <defs>
        <linearGradient id={`${id}-front`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" stopOpacity="0.9" />
          <stop offset="1" stopColor="#6d5efc" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      {/* back cards */}
      <rect x="6" y="16" width="44" height="64" rx="10" fill="#18233f" stroke="#334155" strokeOpacity="0.5" />
      <rect x="110" y="16" width="44" height="64" rx="10" fill="#18233f" stroke="#334155" strokeOpacity="0.5" />
      {/* front card */}
      <rect x="38" y="6" width="84" height="84" rx="14" fill={`url(#${id}-front)`} />
      {kind === 'photo' ? (
        <>
          <circle cx="62" cy="32" r="7" fill="#0a1020" fillOpacity="0.55" />
          <path d="M44 78 L72 50 L90 68 L102 56 L118 72 V78 Z" fill="#0a1020" fillOpacity="0.5" />
        </>
      ) : (
        <>
          <circle cx="80" cy="48" r="17" fill="#0a1020" fillOpacity="0.5" />
          <path d="M75 40 L90 48 L75 56 Z" fill="#e6ebf5" />
        </>
      )}
    </svg>
  )
}
