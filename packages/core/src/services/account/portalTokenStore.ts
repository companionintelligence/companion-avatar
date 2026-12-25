import type { PortalProfile } from "./portalDeviceAuth";

/** A kept CI Portal sign-in: the token pair, when the access token runs out, and whose it is. */
export interface PortalTokens {
  accessToken: string;
  /**
   * The one-time refresh token, or null: always null in a build that cannot use one (the website,
   * the desktop app, visionOS; see httpTransport.ts), so a page script can never take it.
   */
  refreshToken: string | null;
  /** When the access token runs out, epoch ms on this device's clock. */
  expiresAt: number;
  /** The scope the Portal granted, space-separated; null when it said none. */
  scope: string | null;
  profile: PortalProfile;
}

/**
 * Where a sign-in's tokens are kept between renewals. The session keeps a renewed pair here before
 * it hands the new access token out: the refresh token it presented is spent, and the new one is
 * the only way back.
 *
 * Two kinds:
 * - {@link MemoryTokenStore}, the default in every build: the tokens live in this page's memory and
 *   nowhere else, as they always have. Closing the app or the tab signs out.
 * - Native secure storage, the seam: an implementation over the iOS Keychain and the Android
 *   Keystore, installed at start-up with `portalAccountSession.useTokenStore(store)`, would keep a
 *   sign-in across launches. None is added: Capacitor has no secure store of its own (its
 *   Preferences plugin and the web view's localStorage are plain text, which a refresh token that
 *   lasts a week must never be in), and a third-party Keychain/Keystore plugin needs a native build,
 *   a store-privacy review and a decision on backups that this change does not make. Without it the
 *   Android and iOS apps still renew for as long as they run.
 *
 * An implementation must keep the profile with the tokens (it is shown before any network call),
 * resolve `save` only once the pair is durably written, and never log what it holds.
 */
export interface PortalTokenStore {
  load(): Promise<PortalTokens | null>;
  save(tokens: PortalTokens): Promise<void>;
  clear(): Promise<void>;
}

/** Keeps the tokens in memory only: the default. */
export class MemoryTokenStore implements PortalTokenStore {
  private tokens: PortalTokens | null = null;

  async load(): Promise<PortalTokens | null> {
    return this.tokens
      ? { ...this.tokens, profile: { ...this.tokens.profile } }
      : null;
  }

  async save(tokens: PortalTokens): Promise<void> {
    this.tokens = { ...tokens, profile: { ...tokens.profile } };
  }

  async clear(): Promise<void> {
    this.tokens = null;
  }
}

/** A loaded value that has the shape of {@link PortalTokens}, or null. A store's contents are not trusted blindly. */
export function validTokens(value: unknown): PortalTokens | null {
  if (!value || typeof value !== "object") return null;
  const tokens = value as Partial<PortalTokens>;
  const profile = tokens.profile as Partial<PortalProfile> | undefined;
  if (typeof tokens.accessToken !== "string" || !tokens.accessToken)
    return null;
  if (
    typeof tokens.expiresAt !== "number" ||
    !Number.isFinite(tokens.expiresAt)
  )
    return null;
  if (
    !profile ||
    typeof profile !== "object" ||
    typeof profile.subject !== "string"
  )
    return null;
  return {
    accessToken: tokens.accessToken,
    refreshToken:
      typeof tokens.refreshToken === "string" && tokens.refreshToken
        ? tokens.refreshToken
        : null,
    expiresAt: tokens.expiresAt,
    scope:
      typeof tokens.scope === "string" && tokens.scope ? tokens.scope : null,
    profile: {
      subject: profile.subject,
      name: typeof profile.name === "string" ? profile.name : null,
      email: typeof profile.email === "string" ? profile.email : null,
      picture: typeof profile.picture === "string" ? profile.picture : null,
    },
  };
}
