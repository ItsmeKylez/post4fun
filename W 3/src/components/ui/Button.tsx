import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router-dom'

type Variant = 'primary' | 'secondary' | 'ghost'

const base =
  'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium transition-all duration-200 focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50'

const variants: Record<Variant, string> = {
  primary:
    'bg-accent-400 px-4 py-2.5 text-ink-950 shadow-[0_8px_24px_-10px_rgb(34_211_238/0.7)] hover:bg-accent-300',
  secondary:
    'border border-slate-400/20 bg-white/[0.04] px-4 py-2.5 text-slate-100 hover:border-accent-400/40 hover:bg-white/[0.07]',
  ghost: 'px-3 py-2 text-slate-300 hover:bg-white/[0.06] hover:text-white',
}

interface CommonProps {
  variant?: Variant
  children: ReactNode
  className?: string
}

type ButtonProps = CommonProps & { to?: undefined } & ComponentProps<'button'>
type LinkButtonProps = CommonProps & { to: string } & Omit<ComponentProps<typeof Link>, 'to'>

/** Renders a router <Link> when `to` is given, otherwise a native <button>. */
export function Button(props: ButtonProps | LinkButtonProps) {
  const { variant = 'primary', className = '', children, ...rest } = props
  const classes = `${base} ${variants[variant]} ${className}`

  if ('to' in rest && rest.to !== undefined) {
    const { to, ...linkRest } = rest as Omit<LinkButtonProps, keyof CommonProps>
    return (
      <Link to={to} className={classes} {...linkRest}>
        {children}
      </Link>
    )
  }

  const { to: _unused, ...buttonRest } = rest as Omit<ButtonProps, keyof CommonProps>
  void _unused
  return (
    <button type="button" className={classes} {...buttonRest}>
      {children}
    </button>
  )
}
