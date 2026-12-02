# Meta API research — carousel publishing (read from official docs, 2026-12-02)

Status: DOCUMENTATION READ ONLY. Nothing here has been tested against a live Page or app.

## Findings
| Format | What the docs support | Confidence |
|---|---|---|
| Single photo | POST /{page_id}/photos with `url` | Documented |
| Multi-photo post (grid, NOT a swipe carousel) | Upload each photo with `published=false`, then POST /{page_id}/feed with the returned ids. Unpublished uploads expire after ~24h. Scheduled variant needs `published=false`, `scheduled_publish_time`, `unpublished_content_type`, and `temporary=true` on uploads. | Documented (reference page example uses /me/feed — inconsistent; test) |
| Link carousel | POST /{page_id}/feed with `child_attachments` (2-5 items; up to 10 if `multi_share_optimized`, only 5 shown). Each item: `link` (required), `picture` or `image_hash`, `name`, `description`. `multi_share_end_card` toggles end card. | Documented fields; whether it works for ordinary organic Page posts (vs ads) is NOT stated — must test |
| Video carousel | No documentation found. `child_attachments` lists no video field. | Not supported per docs read |
| Reels | 3-step flow on /{page_id}/video_reels (start, rupload, finish). Single video per reel; 9:16, 3-90s. Cap 30 API posts/24h. No carousel. | Documented |
| Scheduling | `published=false` + `scheduled_publish_time` on /feed; window 10 min to 30 days (guide) vs 75 days (reference) — conflicting, test. | Documented, conflicting |

## Permissions
`pages_manage_posts`, `pages_read_engagement`, `pages_show_list`, plus `publish_video` for video. User needs
CREATE_CONTENT task on the Page. Use a Page access token. Going live for non-test users requires Meta App Review.

## Verdict
- "Photo Carousel PE" / "Video Carousel PE" are not terms in Meta's docs; we cannot confirm they map to any API format.
- A true swipeable PHOTO carousel is not documented as an organic-Page API feature. Closest documented: link carousel via
  `child_attachments` (each card links to a URL) and multi-photo grid posts.
- A multi-VIDEO carousel is not documented at all.

## Next verification step (needs a Meta developer app + test Page)
1. POST /feed with child_attachments (images only) to a test Page; observe result.
2. Try adding video-related fields to a child; observe error.
3. Confirm multi-photo flow and scheduling window.

## Milestone 8 note
Publishing code (server/publisher.mjs) implements the *documented* link-carousel and multi-photo flows above. Nothing was verified live.
If the Format Lab shows Meta rejects `child_attachments` for organic posts, `link_carousel` must be removed or disabled and only `photo_grid` kept.

## Sources
- https://developers.facebook.com/documentation/pages-api/posts
- https://developers.facebook.com/docs/graph-api/reference/page/feed/
- https://developers.facebook.com/docs/graph-api/reference/page/photos
- https://developers.facebook.com/documentation/video-api/guides/reels-publishing
