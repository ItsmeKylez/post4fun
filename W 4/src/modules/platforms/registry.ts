import { PLATFORM_IDS, type PlatformAdapter, type PlatformCapabilities, type PlatformId } from "@/modules/platforms/types";

/**
 * Capability declarations per platform.
 *
 * IMPORTANT: these are conservative first-pass declarations written without live access to the
 * platforms' documentation. Scope names, formats and restrictions MUST be re-verified against each
 * platform's official developer docs at the start of Milestone 2, before any adapter relies on them.
 */
const declarations: PlatformCapabilities[] = [
  {
    id: "FACEBOOK",
    displayName: "Facebook",
    authMethods: ["oauth2"],
    accountTypes: [{ id: "page", label: "Page", canPublish: true }],
    contentFormats: ["text", "link", "image", "image_carousel", "video"],
    operations: ["publish_now", "native_schedule", "delete", "read_status", "read_analytics"],
    permissions: [
      { name: "pages_manage_posts", purpose: "Publish to Pages", requiresPlatformReview: true },
      { name: "pages_read_engagement", purpose: "Read Page posts and status", requiresPlatformReview: true },
    ],
    notes: ["Publishing targets Pages, not personal profiles."],
  },
  {
    id: "INSTAGRAM",
    displayName: "Instagram",
    authMethods: ["oauth2"],
    accountTypes: [
      { id: "business", label: "Business", canPublish: true },
      { id: "creator", label: "Creator", canPublish: true },
      { id: "personal", label: "Personal", canPublish: false },
    ],
    contentFormats: ["image", "image_carousel", "video", "short_video", "story"],
    operations: ["publish_now", "read_status", "read_analytics"],
    permissions: [
      { name: "instagram_business_content_publish", purpose: "Publish media", requiresPlatformReview: true },
    ],
    notes: ["Content publishing requires a professional (Business/Creator) account."],
  },
  {
    id: "TIKTOK",
    displayName: "TikTok",
    authMethods: ["oauth2"],
    accountTypes: [{ id: "creator", label: "Creator account", canPublish: true }],
    contentFormats: ["video", "short_video", "image_carousel"],
    operations: ["publish_now", "read_status"],
    permissions: [
      { name: "video.publish", purpose: "Direct post via Content Posting API", requiresPlatformReview: true },
      { name: "video.upload", purpose: "Upload as draft", requiresPlatformReview: true },
    ],
    notes: ["Unaudited apps may be limited to private visibility; audit status must be tracked per app."],
  },
  {
    id: "YOUTUBE",
    displayName: "YouTube",
    authMethods: ["oauth2"],
    accountTypes: [{ id: "channel", label: "Channel", canPublish: true }],
    contentFormats: ["video", "short_video"],
    operations: ["publish_now", "native_schedule", "delete", "read_status", "read_analytics"],
    permissions: [
      { name: "https://www.googleapis.com/auth/youtube.upload", purpose: "Upload videos", requiresPlatformReview: true },
    ],
    notes: ["API project verification affects default visibility of uploaded videos; daily quota applies."],
  },
  {
    id: "X",
    displayName: "X",
    authMethods: ["oauth2_pkce"],
    accountTypes: [{ id: "profile", label: "Profile", canPublish: true }],
    contentFormats: ["text", "link", "image", "video"],
    operations: ["publish_now", "delete", "read_status"],
    permissions: [
      { name: "tweet.write", purpose: "Create posts", requiresPlatformReview: false },
      { name: "users.read", purpose: "Identify the connected account", requiresPlatformReview: false },
    ],
    notes: ["API access tier and rate limits depend on the developer plan."],
  },
  {
    id: "LINKEDIN",
    displayName: "LinkedIn",
    authMethods: ["oauth2"],
    accountTypes: [
      { id: "member", label: "Member profile", canPublish: true },
      { id: "organization", label: "Organization page", canPublish: true },
    ],
    contentFormats: ["text", "link", "image", "image_carousel", "video"],
    operations: ["publish_now", "delete", "read_status"],
    permissions: [
      { name: "w_member_social", purpose: "Post as a member", requiresPlatformReview: false },
      { name: "w_organization_social", purpose: "Post as an organization", requiresPlatformReview: true },
    ],
    notes: ["Organization posting requires approved product access."],
  },
  {
    id: "THREADS",
    displayName: "Threads",
    authMethods: ["oauth2"],
    accountTypes: [{ id: "profile", label: "Profile", canPublish: true }],
    contentFormats: ["text", "link", "image", "image_carousel", "video"],
    operations: ["publish_now", "read_status", "read_analytics"],
    permissions: [
      { name: "threads_basic", purpose: "Identify the account", requiresPlatformReview: true },
      { name: "threads_content_publish", purpose: "Publish threads", requiresPlatformReview: true },
    ],
    notes: [],
  },
  {
    id: "PINTEREST",
    displayName: "Pinterest",
    authMethods: ["oauth2"],
    accountTypes: [{ id: "business", label: "Business account", canPublish: true }],
    contentFormats: ["image", "image_carousel", "video"],
    operations: ["publish_now", "delete", "read_analytics"],
    permissions: [
      { name: "pins:write", purpose: "Create Pins", requiresPlatformReview: true },
      { name: "boards:read", purpose: "List boards as publishing targets", requiresPlatformReview: true },
    ],
    notes: ["Pins are published to a board; a board must be selected per post."],
  },
  {
    id: "BLUESKY",
    displayName: "Bluesky",
    authMethods: ["oauth2_pkce", "app_password"],
    accountTypes: [{ id: "profile", label: "Profile", canPublish: true }],
    contentFormats: ["text", "link", "image", "video"],
    operations: ["publish_now", "delete", "read_status"],
    permissions: [{ name: "atproto", purpose: "Write records to the user's repository", requiresPlatformReview: false }],
    notes: ["No native scheduling: scheduled posts are published by our own queue at the due time."],
  },
];

const byId = new Map<PlatformId, PlatformAdapter>(
  declarations.map((capabilities) => [capabilities.id, { capabilities }]),
);

export function getPlatformAdapter(id: PlatformId): PlatformAdapter {
  const adapter = byId.get(id);
  if (!adapter) throw new Error(`No adapter registered for platform ${id}`);
  return adapter;
}

export function listPlatformAdapters(): PlatformAdapter[] {
  return PLATFORM_IDS.map(getPlatformAdapter);
}
