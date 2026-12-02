import { useCallback, useEffect, useRef, useState } from 'react'

const revoke = (url: string) => {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url)
}

export const MIN_CARDS = 2
export const MAX_CARDS = 10
export const MAX_FILE_MB = 8
export const HEADLINE_MAX = 35 // Meta's link-carousel docs say names truncate at ~35 chars
export const DESCRIPTION_MAX = 30

export interface PhotoCard {
  id: string
  fileName: string
  previewUrl: string
  /** Set for photos not yet uploaded to the drafts server. */
  file?: File
  /** Set once the image is stored on the drafts server. */
  imageId?: string
  headline: string
  description: string
  link: string
}

export function isValidHttpUrl(value: string): boolean {
  if (!value) return true
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * In-memory card state for the Photo Carousel composer. Nothing is uploaded or
 * persisted; preview URLs are object URLs revoked on removal/unmount.
 */
export function usePhotoCards() {
  const [cards, setCards] = useState<PhotoCard[]>([])
  const [errors, setErrors] = useState<string[]>([])
  const cardsRef = useRef(cards)
  cardsRef.current = cards

  useEffect(
    () => () => {
      cardsRef.current.forEach((c) => revoke(c.previewUrl))
    },
    [],
  )

  const addFiles = useCallback((files: FileList | File[]) => {
    const problems: string[] = []
    const incoming: PhotoCard[] = []
    const room = MAX_CARDS - cardsRef.current.length
    for (const file of Array.from(files)) {
      if (incoming.length >= room) {
        problems.push(`Only ${MAX_CARDS} cards are allowed; extra files were skipped.`)
        break
      }
      if (!file.type.startsWith('image/')) {
        problems.push(`${file.name} is not an image.`)
        continue
      }
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        problems.push(`${file.name} is larger than ${MAX_FILE_MB} MB.`)
        continue
      }
      incoming.push({
        id: crypto.randomUUID(),
        fileName: file.name,
        previewUrl: URL.createObjectURL(file),
        file,
        headline: '',
        description: '',
        link: '',
      })
    }
    setErrors(problems)
    if (incoming.length) setCards((prev) => [...prev, ...incoming])
  }, [])

  const updateCard = useCallback((id: string, patch: Partial<Omit<PhotoCard, 'id'>>) => {
    setCards((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  }, [])

  const removeCard = useCallback((id: string) => {
    setCards((prev) => {
      const gone = prev.find((c) => c.id === id)
      if (gone) revoke(gone.previewUrl)
      return prev.filter((c) => c.id !== id)
    })
  }, [])

  const moveCard = useCallback((id: string, dir: -1 | 1) => {
    setCards((prev) => {
      const i = prev.findIndex((c) => c.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }, [])

  const clearAll = useCallback(() => {
    cardsRef.current.forEach((c) => revoke(c.previewUrl))
    setCards([])
    setErrors([])
  }, [])

  /** Replace all cards (used when loading or after saving a draft). Old blob URLs are released. */
  const replaceCards = useCallback((next: PhotoCard[]) => {
    cardsRef.current.forEach((c) => revoke(c.previewUrl))
    setCards(next)
    setErrors([])
  }, [])

  return { cards, errors, addFiles, updateCard, removeCard, moveCard, clearAll, replaceCards }
}
