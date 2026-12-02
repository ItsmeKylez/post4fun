import { ImageOff } from 'lucide-react'
import type { PhotoCard } from './usePhotoCards'

function host(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** Rough approximation of a swipeable Page post. This is NOT Facebook's rendering. */
export function CarouselPreview({ cards, caption }: { cards: PhotoCard[]; caption: string }) {
  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center gap-3 border-b border-slate-400/10 px-4 py-3">
        <div className="size-9 rounded-full bg-ink-700" aria-hidden />
        <div>
          <p className="text-sm font-medium text-slate-200">Your Page</p>
          <p className="text-[11px] text-slate-500">Preview · not connected</p>
        </div>
      </div>
      <p className="whitespace-pre-wrap break-words px-4 py-3 text-sm text-slate-300">
        {caption || <span className="text-slate-600">Your caption appears here.</span>}
      </p>
      {cards.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-4 pb-8 pt-4 text-center text-slate-500">
          <ImageOff className="size-6" aria-hidden />
          <p className="text-sm">Add photos to see the carousel.</p>
        </div>
      ) : (
        <ul className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4" aria-label="Carousel preview">
          {cards.map((c, i) => (
            <li key={c.id} className="w-56 shrink-0 snap-start overflow-hidden rounded-xl border border-slate-400/15 bg-ink-900">
              <img src={c.previewUrl} alt={`Preview card ${i + 1}`} className="aspect-square w-full object-cover" />
              <div className="space-y-0.5 p-3">
                {c.link && host(c.link) && <p className="truncate text-[11px] uppercase text-slate-500">{host(c.link)}</p>}
                <p className="truncate text-sm font-medium text-slate-100">{c.headline || `Card ${i + 1}`}</p>
                {c.description && <p className="truncate text-xs text-slate-400">{c.description}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
