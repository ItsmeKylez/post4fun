import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { DESCRIPTION_MAX, HEADLINE_MAX, isValidHttpUrl, type PhotoCard } from './usePhotoCards'

interface CardEditorProps {
  card: PhotoCard
  index: number
  total: number
  onChange: (patch: Partial<Omit<PhotoCard, 'id'>>) => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
}

const field =
  'w-full rounded-lg border border-slate-400/15 bg-ink-900/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 transition-colors focus:border-accent-400/50 focus:outline-none'

export function CardEditor({ card, index, total, onChange, onMove, onRemove }: CardEditorProps) {
  const linkOk = isValidHttpUrl(card.link)
  const n = index + 1
  return (
    <li className="panel flex gap-4 p-3 sm:p-4">
      <img
        src={card.previewUrl}
        alt={`Card ${n}: ${card.fileName}`}
        className="size-20 shrink-0 rounded-lg border border-slate-400/15 object-cover sm:size-24"
      />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs text-slate-500">
            <span className="font-medium text-slate-300">Card {n}</span> · {card.fileName}
          </p>
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={index === 0}
              aria-label={`Move card ${n} up`}
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-30"
            >
              <ArrowUp className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={index === total - 1}
              aria-label={`Move card ${n} down`}
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-30"
            >
              <ArrowDown className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove card ${n}`}
              className="rounded-md p-1.5 text-slate-400 hover:bg-red-400/10 hover:text-red-300"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        </div>
        <input
          className={field}
          placeholder="Headline"
          maxLength={HEADLINE_MAX}
          value={card.headline}
          onChange={(e) => onChange({ headline: e.target.value })}
          aria-label={`Card ${n} headline`}
        />
        <input
          className={field}
          placeholder="Description"
          maxLength={DESCRIPTION_MAX}
          value={card.description}
          onChange={(e) => onChange({ description: e.target.value })}
          aria-label={`Card ${n} description`}
        />
        <input
          className={`${field} ${linkOk ? '' : 'border-red-400/50'}`}
          placeholder="https://example.com (optional)"
          inputMode="url"
          value={card.link}
          onChange={(e) => onChange({ link: e.target.value.trim() })}
          aria-label={`Card ${n} link`}
          aria-invalid={!linkOk}
        />
        {!linkOk && <p className="text-xs text-red-300">Enter a full http(s) URL.</p>}
      </div>
    </li>
  )
}
