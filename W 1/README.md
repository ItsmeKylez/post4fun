# Facebook Carousel Studio — Phase 1 (Foundation & Dashboard)

React 19 + Vite 8 + TypeScript + Tailwind CSS 4 + React Router + Lucide + Framer Motion.

## Run
    npm install
    npm run server     # terminal 1: local drafts API on 127.0.0.1:8787 (needs Node >= 22.5)
    npm run dev        # terminal 2: http://localhost:5173 (proxies /api to the server)
    npm run build      # typecheck + production build
    npm run preview

## Status
UI shell only. No backend, no Meta/Facebook integration, no publishing, no scheduling.
Dashboard statistics show "—" (no data), clearly labelled as placeholder.

## Implemented
Layout (collapsible sidebar, mobile drawer, topbar with breadcrumbs, notification + profile placeholders),
Dashboard, Create Post selection, and placeholder pages for photo/video composers, scheduled, published,
connected pages, settings, and a 404.

## Structure
src/components/{layout,dashboard,ui}, src/pages, src/routes, src/lib, src/styles

## Phase 2A (started without a Phase 2 spec — user said "continue")
- Photo Carousel composer at /create/photo-carousel: add 2-10 images, headline/description/link per card,
  reorder, remove, caption, live approximate preview, **Save draft** (?draft=ID), saved-drafts list, delete.
  The Publish button is disabled; nothing is ever sent to Facebook.
  Files: src/components/composer/*, src/pages/PhotoCarouselPage.tsx, src/lib/api.ts.
- Drafts backend: server/index.mjs — plain node:http + built-in node:sqlite (no new npm deps). Data in ./data/studio.db
  (git-ignored, excluded from the ZIP). Binds to 127.0.0.1 only. NO authentication: local single-user use only.
  node:sqlite is EXPERIMENTAL in Node 22 (warning silenced in `npm run server`). Images stored as BLOBs (PNG/JPEG/GIF/WebP, <= 8 MB).
  API: GET/POST /api/drafts, GET/PUT/DELETE /api/drafts/:id, POST /api/drafts/:id/images, GET /api/images/:id.
- Dashboard "Drafts" stat is real when the server runs (else "—"). Other stats remain placeholders.
- Research: docs/META_API_RESEARCH.md; setup + test plan: docs/META_APP_SETUP.md (docs read only, nothing tested live). Format (link carousel vs photo grid) undecided.
- Video Carousel composer: still a placeholder. Meta docs show no multi-video carousel support.

## Not verified yet
Meta's support for our "Photo PE" / "Video PE" carousel formats must be verified against official
Meta documentation before Phase 2+ claims anything about publishing.

## Next
Phase 2 awaits user approval.
