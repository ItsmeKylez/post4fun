import { motion } from 'framer-motion'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CarouselGlyph } from './CarouselGlyph'

interface CreateOptionCardProps {
  kind: 'photo' | 'video'
  title: string
  description: string
  cta: string
  to: string
  /** Optional extra copy, shown on the Create Post page. */
  detail?: string
}

export function CreateOptionCard({ kind, title, description, cta, to, detail }: CreateOptionCardProps) {
  return (
    <motion.div whileHover={{ y: -2 }} transition={{ duration: 0.2 }} className="h-full">
      <Link
        to={to}
        className="panel panel-interactive group relative flex h-full flex-col overflow-hidden p-6 sm:p-7"
      >
        <div
          className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-accent-400/10 blur-3xl transition-opacity duration-300 group-hover:opacity-100"
          aria-hidden
        />
        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="text-[11px] font-medium uppercase tracking-wider text-accent-300">
              {kind === 'photo' ? 'Photo' : 'Video'} · Facebook Page
            </span>
            <h3 className="mt-2 text-xl font-semibold tracking-tight text-white">{title}</h3>
          </div>
          <CarouselGlyph kind={kind} className="h-16 w-auto shrink-0 opacity-95 sm:h-20" />
        </div>

        <p className="relative mt-4 text-sm leading-6 text-slate-400">{description}</p>
        {detail && <p className="relative mt-3 text-sm leading-6 text-slate-500">{detail}</p>}

        <span className="relative mt-6 inline-flex items-center gap-2 self-start rounded-xl bg-accent-400 px-4 py-2.5 text-sm font-medium text-ink-950 shadow-[0_8px_24px_-10px_rgb(34_211_238/0.7)] transition-colors group-hover:bg-accent-300">
          {cta}
          <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
        </span>
      </Link>
    </motion.div>
  )
}
