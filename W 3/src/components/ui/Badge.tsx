import type { ReactNode } from 'react'

type Tone = 'neutral' | 'accent' | 'warning' | 'success' | 'danger'

const tones: Record<Tone, string> = {
  neutral: 'border-slate-500/25 bg-slate-400/10 text-slate-300',
  accent: 'border-accent-400/30 bg-accent-400/10 text-accent-300',
  warning: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  success: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  danger: 'border-red-400/30 bg-red-400/10 text-red-300',
}

interface BadgeProps {
  children: ReactNode
  tone?: Tone
  className?: string
}

export function Badge({ children, tone = 'neutral', className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  )
}
