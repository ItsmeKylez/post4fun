import { FilePen, ImagePlus, Info, Loader2, Save, TriangleAlert, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, imageUrl, type DraftDto, type DraftSummary } from '../lib/api'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { PageHeader } from '../components/ui/PageHeader'
import { CardEditor } from '../components/composer/CardEditor'
import { CarouselPreview } from '../components/composer/CarouselPreview'
import { PublishPanel } from '../components/composer/PublishPanel'
import {
  MAX_CARDS,
  MAX_FILE_MB,
  MIN_CARDS,
  isValidHttpUrl,
  usePhotoCards,
  type PhotoCard,
} from '../components/composer/usePhotoCards'

function fromDraft(d: DraftDto): PhotoCard[] {
  return d.cards.map((c) => ({
    id: c.id,
    fileName: c.imageId ? 'Saved photo' : 'No photo',
    previewUrl: c.imageId ? imageUrl(c.imageId) : '',
    imageId: c.imageId ?? undefined,
    headline: c.headline,
    description: c.description,
    link: c.link,
  }))
}

export function PhotoCarouselPage() {
  const { cards, errors, addFiles, updateCard, removeCard, moveCard, clearAll, replaceCards } = usePhotoCards()
  const [caption, setCaption] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const [params, setParams] = useSearchParams()
  const draftId = params.get('draft')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [drafts, setDrafts] = useState<DraftSummary[] | null>(null)
  const [serverDown, setServerDown] = useState(false)
  const [savedSig, setSavedSig] = useState('')
  const loadedFor = useRef<string | null>(null)

  const signature = useMemo(
    () =>
      JSON.stringify([
        caption,
        cards.map((c) => [c.id, c.headline, c.description, c.link, c.imageId ?? (c.file ? 'new' : '')]),
      ]),
    [caption, cards],
  )
  const dirty = signature !== savedSig && (cards.length > 0 || caption !== '' || savedSig !== '')

  const refreshDrafts = useCallback(async () => {
    try {
      setDrafts(await api.listDrafts())
      setServerDown(false)
    } catch {
      setDrafts(null)
      setServerDown(true)
    }
  }, [])

  useEffect(() => {
    void refreshDrafts()
  }, [refreshDrafts])

  // Load the draft named in the URL (?draft=ID), once per id.
  useEffect(() => {
    if (!draftId || loadedFor.current === draftId) return
    loadedFor.current = draftId
    api
      .getDraft(draftId)
      .then((d) => {
        replaceCards(fromDraft(d))
        setCaption(d.caption)
        setSavedSig(
          JSON.stringify([d.caption, d.cards.map((c) => [c.id, c.headline, c.description, c.link, c.imageId ?? ''])]),
        )
        setNotice(null)
      })
      .catch((e: Error) => {
        loadedFor.current = null
        setParams({}, { replace: true })
        setNotice({ tone: 'error', text: `Could not open draft: ${e.message}` })
      })
  }, [draftId, replaceCards, setParams])

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function saveDraft() {
    setSaving(true)
    setNotice(null)
    try {
      const id = draftId ?? (await api.createDraft()).id
      const uploaded: PhotoCard[] = []
      for (const c of cards) {
        if (c.file && !c.imageId) uploaded.push({ ...c, imageId: (await api.uploadImage(id, c.file)).id })
        else uploaded.push(c)
      }
      const saved = await api.saveDraft(id, {
        caption,
        cards: uploaded.map((c) => ({
          id: c.id,
          headline: c.headline,
          description: c.description,
          link: c.link,
          imageId: c.imageId ?? null,
        })),
      })
      loadedFor.current = id
      replaceCards(fromDraft(saved))
      setSavedSig(
        JSON.stringify([saved.caption, saved.cards.map((c) => [c.id, c.headline, c.description, c.link, c.imageId ?? ''])]),
      )
      if (!draftId) setParams({ draft: id }, { replace: true })
      setNotice({ tone: 'ok', text: 'Draft saved on this machine. It has not been published.' })
      void refreshDrafts()
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : 'Save failed' })
    } finally {
      setSaving(false)
    }
  }

  async function deleteDraft(id: string) {
    if (!window.confirm('Delete this draft and its photos?')) return
    try {
      await api.deleteDraft(id)
      if (id === draftId) {
        loadedFor.current = null
        setParams({}, { replace: true })
        replaceCards([])
        setCaption('')
        setSavedSig('')
      }
      void refreshDrafts()
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : 'Delete failed' })
    }
  }

  function startNew() {
    if (dirty && !window.confirm('Discard unsaved changes?')) return
    loadedFor.current = null
    setParams({}, { replace: true })
    replaceCards([])
    setCaption('')
    setSavedSig('')
    setNotice(null)
  }

  const missingPhotos = cards.some((c) => !c.previewUrl)

  const enoughCards = cards.length >= MIN_CARDS
  const linksOk = cards.every((c) => isValidHttpUrl(c.link))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Photo Carousel PE"
        badge={<Badge tone="warning">Drafts only · not publishable</Badge>}
        description="Arrange photos, preview the carousel, and save drafts on this machine. Nothing is sent to Facebook."
        actions={
          <>
            {cards.length > 0 && (
              <Button variant="ghost" onClick={clearAll}>
                Clear all
              </Button>
            )}
            <Button variant="ghost" onClick={startNew}>
              New draft
            </Button>
            <Button variant="secondary" to="/create">
              Back
            </Button>
          </>
        }
      />

      <div className="flex gap-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-3 text-sm text-amber-200/90">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          Meta's documentation does not confirm a swipeable organic photo carousel for Pages. The final format (link
          carousel or photo grid) is undecided. See <code>docs/META_API_RESEARCH.md</code>. Drafts are stored in a local
          database on this computer only.
        </p>
      </div>

      {serverDown && (
        <div role="status" className="flex gap-3 rounded-xl border border-slate-400/20 bg-white/[0.03] p-3 text-sm text-slate-300">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden />
          <p>
            Drafts server isn't running, so saving is unavailable. Start it in a second terminal with{' '}
            <code>npm run server</code>. You can still edit and preview.
          </p>
        </div>
      )}
      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border p-3 text-sm ${
            notice.tone === 'error'
              ? 'border-red-400/25 bg-red-400/[0.06] text-red-200'
              : 'border-emerald-400/25 bg-emerald-400/[0.06] text-emerald-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <section className="space-y-4" aria-label="Carousel editor">
          <div className="panel p-4">
            <label htmlFor="caption" className="text-sm font-medium text-slate-200">
              Caption
            </label>
            <textarea
              id="caption"
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write the post text…"
              className="mt-2 w-full rounded-lg border border-slate-400/15 bg-ink-900/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-accent-400/50 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-400">
              {cards.length} / {MAX_CARDS} cards · min {MIN_CARDS}
            </p>
            <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={cards.length >= MAX_CARDS}>
              <ImagePlus className="size-4" aria-hidden /> Add photos
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              aria-label="Choose photos"
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </div>

          {errors.length > 0 && (
            <ul role="alert" className="space-y-1 rounded-xl border border-red-400/25 bg-red-400/[0.06] p-3 text-sm text-red-200">
              {errors.map((e) => (
                <li key={e} className="flex gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {e}
                </li>
              ))}
            </ul>
          )}

          {cards.length === 0 ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="panel panel-interactive flex w-full flex-col items-center gap-2 px-6 py-12 text-center"
            >
              <ImagePlus className="size-6 text-accent-300" aria-hidden />
              <span className="text-sm font-medium text-slate-200">Add {MIN_CARDS}–{MAX_CARDS} photos to start</span>
              <span className="text-xs text-slate-500">Images only, up to {MAX_FILE_MB} MB each. Kept in your browser.</span>
            </button>
          ) : (
            <ul className="space-y-3">
              {cards.map((c, i) => (
                <CardEditor
                  key={c.id}
                  card={c}
                  index={i}
                  total={cards.length}
                  onChange={(p) => updateCard(c.id, p)}
                  onMove={(d) => moveCard(c.id, d)}
                  onRemove={() => removeCard(c.id)}
                />
              ))}
            </ul>
          )}

          <div className="panel flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-sm text-slate-400">
              {!enoughCards
                ? `Add at least ${MIN_CARDS} photos.`
                : !linksOk
                  ? 'Fix invalid links.'
                  : dirty
                    ? 'Unsaved changes.'
                    : draftId
                      ? 'All changes saved.'
                      : 'Save the draft to enable publishing.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={saveDraft}
                disabled={saving || serverDown || !linksOk || (cards.length === 0 && caption === '') || missingPhotos}
              >
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
                {saving ? 'Saving…' : 'Save draft'}
              </Button>
            </div>
          </div>

          <PublishPanel draftId={draftId} dirty={dirty} ready={enoughCards && linksOk && !missingPhotos} cardCount={cards.length} />
        </section>

        <aside className="xl:sticky xl:top-20 xl:self-start" aria-label="Preview">
          <h2 className="mb-2 text-sm font-semibold text-slate-200">Preview</h2>
          <CarouselPreview cards={cards} caption={caption} />
          <p className="mt-2 text-xs text-slate-500">Approximation only. Facebook's actual rendering may differ.</p>

          <h2 className="mb-2 mt-6 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <FilePen className="size-4 text-slate-500" aria-hidden /> Saved drafts
          </h2>
          <div className="panel divide-y divide-slate-400/10">
            {drafts === null ? (
              <p className="p-4 text-sm text-slate-500">{serverDown ? 'Unavailable: drafts server not running.' : 'Loading…'}</p>
            ) : drafts.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">No saved drafts yet.</p>
            ) : (
              drafts.map((d) => (
                <div key={d.id} className="flex items-center gap-2 p-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (d.id === draftId) return
                      if (dirty && !window.confirm('Discard unsaved changes?')) return
                      setParams({ draft: d.id })
                    }}
                    className="min-w-0 flex-1 rounded-md px-1 py-0.5 text-left hover:bg-white/[0.05]"
                    aria-current={d.id === draftId ? 'true' : undefined}
                  >
                    <span className="block truncate text-sm text-slate-200">{d.caption || 'Untitled draft'}</span>
                    <span className="block text-xs text-slate-500">
                      {d.cardCount} card{d.cardCount === 1 ? '' : 's'} · {new Date(d.updatedAt).toLocaleString()}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteDraft(d.id)}
                    aria-label={`Delete draft ${d.caption || 'Untitled draft'}`}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-400/10 hover:text-red-300"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
