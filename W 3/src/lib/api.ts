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

export interface SessionDto {
  authenticated: boolean
  /** True only when the server runs on loopback without APP_PASSWORD (local development). */
  authDisabled: boolean
  csrfToken: string
}

export interface MetaPageDto {
  id: string
  name: string
  category: string
  /** Your Facebook account has the CREATE_CONTENT task on this Page (required to publish). */
  canCreateContent: boolean
  enabled: boolean
}

export interface MetaStatusDto {
  /** False when the server has no META_* settings. */
  configured: boolean
  connected: boolean
  user?: { id: string; name: string }
  grantedPermissions?: string[]
  declinedPermissions?: string[]
  missingPermissions?: string[]
  requiredPermissions?: string[]
  tokenExpiresAt?: string | null
  connectedAt?: string
  pages: MetaPageDto[]
}

export interface LabStep {
  label: string
  method?: string
  path?: string
  params?: Record<string, string>
  ok?: boolean
  response?: unknown
  error?: { message?: string; code?: number; subcode?: number; type?: string; traceId?: string; userMessage?: string; httpStatus?: number }
}

export interface LabRun {
  id: string
  createdAt: string
  pageId: string
  test: string
  title: string
  mode: 'published' | 'unpublished'
  ok: boolean
  note: string
  subattachmentCount: number | null
  steps: LabStep[]
  readback: unknown
  cleanup: { kind: string; id: string; deleted: boolean; kept?: boolean }[]
  caveat: string
}

export type PublishFormat = 'link_carousel' | 'photo_grid'
export type PublishVisibility = 'published' | 'unpublished'
export type PublishStatus = 'scheduled' | 'queued' | 'running' | 'succeeded' | 'failed' | 'unknown' | 'cancelled'

export interface PublishErrorDto {
  message?: string
  code?: number
  subcode?: number
  traceId?: string
  userMessage?: string
  hint?: string
}

export interface PublishJobDto {
  id: string
  draftId: string
  pageId: string
  pageName: string
  format: PublishFormat
  formatTitle: string
  visibility: PublishVisibility
  caption: string
  cardCount: number
  status: PublishStatus
  attempts: number
  fbPostId: string | null
  permalink: string | null
  error: PublishErrorDto | null
  retryOf: string | null
  /** UTC ISO time for scheduled posts, otherwise null. */
  scheduledFor: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

export interface PublishRequest {
  draftId: string
  pageId: string
  format: PublishFormat
  visibility: PublishVisibility
  /** UTC ISO time; omit to publish now. Scheduled posts always publish live. */
  scheduledFor?: string
  confirm: true
}

export interface LabRequest {
  pageId: string
  test: string
  mode: 'published' | 'unpublished'
  keep: boolean
  confirm: true
  draftId?: string
  imageUrls?: string[]
  linkUrl?: string
  videoId?: string
}

let csrfToken = ''
let unauthorizedHandler: (() => void) | null = null
export function setCsrfToken(token: string) {
  csrfToken = token
}
/** Called when any API request (except login) comes back 401, e.g. the session expired. */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn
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
  const method = (init?.method ?? 'GET').toUpperCase()
  const headers = new Headers(init?.headers)
  if (method !== 'GET' && method !== 'HEAD' && csrfToken) headers.set('X-CSRF-Token', csrfToken)
  try {
    res = await fetch(path, { ...init, headers, credentials: 'same-origin' })
  } catch {
    throw new ApiError(0, 'Drafts server is not reachable. Start it with `npm run server`.')
  }
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => null)
  if (res.status === 401 && path !== '/api/login') unauthorizedHandler?.()
  if (!res.ok) throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`)
  return body as T
}

export const imageUrl = (id: string) => `/api/images/${id}`

export const api = {
  getSession: () => request<SessionDto>('/api/session'),
  login: (username: string, password: string) =>
    request<SessionDto>('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<SessionDto>('/api/logout', { method: 'POST' }),
  metaStatus: () => request<MetaStatusDto>('/api/meta/status'),
  metaConnect: () => request<{ url: string }>('/api/meta/connect', { method: 'POST' }),
  metaRefresh: () => request<MetaStatusDto>('/api/meta/refresh', { method: 'POST' }),
  metaDisconnect: () => request<MetaStatusDto>('/api/meta/disconnect', { method: 'POST' }),
  metaSetPageEnabled: (pageId: string, enabled: boolean) =>
    request<MetaStatusDto>(`/api/meta/pages/${pageId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    }),
  labRuns: () => request<{ tests: Record<string, string>; runs: LabRun[] }>('/api/meta/lab/runs'),
  labRun: (body: LabRequest) =>
    request<LabRun>('/api/meta/lab/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  publish: (body: PublishRequest) =>
    request<PublishJobDto>('/api/publish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  publishJobs: () =>
    request<{ formats: Record<string, { title: string; min: number; max: number }>; counts: Record<string, number>; jobs: PublishJobDto[] }>('/api/publish/jobs'),
  publishCancel: (id: string) => request<PublishJobDto>(`/api/publish/jobs/${id}/cancel`, { method: 'POST' }),
  publishRetry: (id: string, acceptDuplicateRisk: boolean) =>
    request<PublishJobDto>(`/api/publish/jobs/${id}/retry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acceptDuplicateRisk }),
    }),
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
