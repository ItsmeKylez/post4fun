# Meta app setup + carousel test plan

Source: Meta's official docs, read 2026-12-02 (links at bottom). NOT tested live.
Items marked (UNVERIFIED) were not stated in the pages I read — confirm in the dashboard.

## Goal
Find out, with a real test Page, which carousel formats Meta's API actually accepts — before we build publishing.
You only need Standard Access for this (see below), so no App Review is needed for the experiments.

## 1. Create the app (you do this, in your own Facebook account)
1. Register as a Meta developer and log in at developers.facebook.com.
2. Go to developers.facebook.com/apps/creation/.
3. App details: name + contact email.
4. Use cases: pick **Manage everything on your Page**. (Required perms: `business_management`, `pages_show_list`,
   `public_profile`. Use cases cannot be removed after creation.)
5. Business: "I don't want to connect a business portfolio yet" is an offered option. Fine for testing.
6. Finish ("Go to dashboard"). Note the App ID and App Secret (location in dashboard: UNVERIFIED — usually App settings > Basic).
7. Keep the App Secret out of the repo and out of chat. This project's .gitignore already excludes .env files.

Limit: one person can hold a developer/admin role on at most 15 apps not linked to a Meta Verified Business.

## 2. Test Page
Create a throwaway Facebook Page (or use one you own and are fine posting test content on).
Your account must be able to perform the `CREATE_CONTENT` task on it.
Delete test posts afterwards.

## 3. Access level
- **Standard Access**: permissions usable only by people with a role on the app (you). No App Review. Enough for testing.
- **Advanced Access**: needed for anyone without a role on the app (i.e. real customers). Requires App Review per
  permission, and possibly Business Verification; annual Data Use Checkup.
- Whether Standard Access covers `pages_manage_posts` for your own Page in development mode: expected yes, UNVERIFIED —
  the first test below will tell us.

## 4. Get a Page token (Graph Explorer, per Meta's Pages API guide)
1. Open Graph Explorer, select your app, get a User token with: `pages_show_list`, `pages_manage_posts`,
   `pages_read_engagement` (the guide also lists `pages_manage_metadata`). Note: the guide spells one permission
   `pages_manage_read_engagement` — likely a typo; if the dialog doesn't offer it, ignore.
2. GET `/me/accounts` -> response lists each Page's id, tasks, and a Page access token.
3. Use that Page token for the tests. It is short-lived per the guide; long-lived exchange: UNVERIFIED (not in the page I read).
4. Treat tokens as secrets. Paste them nowhere public. Revoke after testing.

## 4b. Connect the app to Carousel Studio (Milestone 5)
1. In the Meta app dashboard add **Facebook Login** settings and put your redirect URI in **Valid OAuth Redirect URIs**
   (exact match, e.g. `https://<your-railway-domain>/api/meta/callback`). Exact dashboard location: UNVERIFIED.
2. Set Railway variables: `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`, `TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`). Redeploy.
3. Open **Connected pages** -> **Connect with Facebook**, approve all permissions, then **Enable** the Pages you want.
4. Standard Access: only people with a role on the app (you) can authorize. RISK (UNVERIFIED): apps created with the "Manage everything on
   your Page" use case may require *Facebook Login for Business* (a `config_id` instead of `scope`). If Facebook shows a
   permissions/"invalid scope" error, tell me the exact message — the connect URL will need adjusting.
5. App must be in a mode that allows your account (Development mode + you hold a role is expected to work; UNVERIFIED).

## 4c. Running the tests in the app (Milestone 6)
Format Lab (sidebar) runs T1–T5 for you on an enabled Page and records Meta's answer. Suggested order: T1 (proves posting works at all), T2, T3, T4, T5.
Use "Unpublished" first; if Facebook won't show unpublished test posts, use "Published" on a throwaway Page. To judge rendering, tick **Keep**, view
the post in Facebook, then delete it. Send me the run JSON (expand a run) or screenshots of anything surprising. T6/T7 are still manual (below).

## 5. Tests to run (Graph Explorer or curl). Record exact request + response for each.
T1 Baseline: POST /{page_id}/feed message="API test" -> expect post id. Delete it.
T2 Multi-photo grid: POST /{page_id}/photos url=<public image> published=false (x3, collect ids);
   POST /{page_id}/feed message=... attached_media[0]={"media_fbid":"<id>"} ... -> expect one post with 3 photos.
   (attached_media was NOT on the reference page I read; verify it works.)
T3 Link carousel: POST /{page_id}/feed with `link`, `child_attachments`=[{link,picture,name,description} x2-5],
   `multi_share_end_card=false`. Observe: success? Renders as swipeable carousel on a normal Page? Or error?
T4 Photo-only cards: child_attachments whose `link` points at your own site, `picture` = image URL.
T5 Video child: try adding `video_id`/video link to a child. Expect rejection — record the exact error.
T6 Scheduling: published=false + scheduled_publish_time = now + 15 min (docs say window 10 min..30 days; reference page
   says 75 days — try 40 days to see which is true).
T7 Reel (single video): the 3-step /{page_id}/video_reels flow, 9:16, 3-90s, needs `publish_video` perm.

## 6. What the results decide
- T3/T4 succeed as a swipeable carousel -> "Photo Carousel" = link carousel; each card needs a destination URL.
- Only T2 works -> Photo Carousel = photo grid post; no swipe.
- T5 fails -> "Video Carousel PE" is not achievable via the public API; offer Reels or a video + link alternatives.
- If "PE" is a format you've seen elsewhere, send an example post URL so we can compare against what the API produces.

## Sources
- https://developers.facebook.com/documentation/development/create-an-app
- https://developers.facebook.com/docs/graph-api/overview/access-levels
- https://developers.facebook.com/documentation/pages-api/getting-started
- https://developers.facebook.com/documentation/pages-api/posts
- https://developers.facebook.com/docs/graph-api/reference/page/feed/
- https://developers.facebook.com/docs/graph-api/reference/page/photos
- https://developers.facebook.com/documentation/video-api/guides/reels-publishing
