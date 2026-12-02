/**
 * Platform adapter contract (Milestone 1: declarations only).
 *
 * Every adapter declares what its platform supports; the rest of the app must consult these
 * declarations instead of assuming platforms share features. Methods that talk to a platform
 * (OAuth, publish, connection test) are added in Milestone 2/3, using official APIs only.
 */

export const PLATFORM_IDS = [
  "FACEBOOK",
  "INSTAGRAM",
  "TIKTOK",
  "YOUTUBE",
  "X",
  "LINKEDIN",
  "THREADS",
  "PINTEREST",
  "BLUESKY",
] as const;

export type PlatformId = (typeof PLATFORM_IDS)[number];

export type ContentFormat =
  | "text"
  | "link"
  | "image"
  | "image_carousel"
  | "video"
  | "short_video"
  | "story";

export type PublishOperation = "publish_now" | "native_schedule" | "delete" | "read_status" | "read_analytics";

export type AuthMethod = "oauth2" | "oauth2_pkce" | "app_password";

export type PermissionRequirement = {
  /** Scope/permission identifier as named by the platform. */
  name: string;
  purpose: string;
  /** True when the platform gates this permission behind an app review/audit. */
  requiresPlatformReview: boolean;
};

export type AccountTypeDeclaration = {
  id: string;
  label: string;
  /** Whether this account type can be a publishing target. */
  canPublish: boolean;
};

export type PlatformCapabilities = {
  id: PlatformId;
  displayName: string;
  authMethods: AuthMethod[];
  accountTypes: AccountTypeDeclaration[];
  contentFormats: ContentFormat[];
  operations: PublishOperation[];
  permissions: PermissionRequirement[];
  /** Notes on platform-specific restrictions that affect product behaviour. */
  notes: string[];
};

/** Milestone 1: capability declaration only. */
export interface PlatformAdapter {
  readonly capabilities: PlatformCapabilities;
}

/** What a successful connection yields. Tokens are plaintext here and must be encrypted before storage. */
export type ConnectedIdentity = {
  externalId: string;
  displayName: string;
  accountType: string;
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: Date | null;
  scopes: string[];
};

export type ConnectErrorKind = "invalid_credentials" | "auth_factor_required" | "rate_limited" | "unavailable" | "invalid_response";

export class ConnectError extends Error {
  readonly kind: ConnectErrorKind;
  constructor(message: string, kind: ConnectErrorKind) {
    super(message);
    this.name = "ConnectError";
    this.kind = kind;
  }
}

/**
 * Connection by user-supplied credential (Bluesky app password). A platform may later swap this
 * for an OAuth connector without changing callers: they only depend on ConnectedIdentity.
 */
export interface CredentialConnector {
  connect(input: { identifier: string; secret: string }): Promise<ConnectedIdentity>;
  refresh(refreshToken: string): Promise<ConnectedIdentity>;
}
