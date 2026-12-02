/** Thin client for the local drafts API (server/index.mjs). */

export interface DraftCardDto {
  id: string
  headline: string
  description: string
  link: string
  imageId: string | null
}

export interface DraftDto {
  id: string
  caption: string
  updatedAt: string
  cards: DraftCardDto[]
}

export interface DraftSummary {
  id: string
  caption: string
  updatedAt: string
  cardCount: number
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError(0, 'Drafts server is not reachable. Start it with `npm run server`.')
  }
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`)
  return body as T
}

export const imageUrl = (id: string) => `/api/images/${id}`

export const api = {
  listDrafts: () => request<{ drafts: DraftSummary[] }>('/api/drafts').then((r) => r.drafts),
  createDraft: () => request<DraftDto>('/api/drafts', { method: 'POST' }),
  getDraft: (id: string) => request<DraftDto>(`/api/drafts/${id}`),
  saveDraft: (id: string, body: { caption: string; cards: DraftCardDto[] }) =>
    request<DraftDto>(`/api/drafts/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  deleteDraft: (id: string) => request<void>(`/api/drafts/${id}`, { method: 'DELETE' }),
  uploadImage: (draftId: string, file: File) =>
    request<{ id: string }>(`/api/drafts/${draftId}/images`, {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    }),
}
