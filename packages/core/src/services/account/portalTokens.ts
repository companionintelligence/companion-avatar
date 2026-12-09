/**
 * CI Portal access tokens and token answers, read on the device. The rules and numbers are those
 * of Companion Compass's sign-in (companion-unity: core's PortalSignIn.cs and OAuthTokens.cs).
 *
 * A token's claims are read without checking its signature: it came straight from the Portal over
 * TLS, and Companion Memory, which it is sent to, verifies it. Nothing read here decides what a
 * server decides. No token is ever logged or put in a message.
 */

/** An access token with less than this left is renewed before it is handed out (PortalSignIn.RefreshMarginSeconds). */
export const REFRESH_MARGIN_MS = 60_000;

/** After a renewal that failed with the tokens kept, the next one waits this long (PortalSignIn.RetryAfterFailureSeconds). */
export const RETRY_AFTER_FAILURE_MS = 10_000;

/**
 * A renewal's timeout (PortalSignIn.RefreshTimeoutSeconds): longer than other requests, since an
 * answer lost after the Portal spent the refresh token means signing in again.
 */
export const REFRESH_TIMEOUT_MS = 30_000;

/** How the Memory the person picked while approving appears in the access token's `aud`: `urn:ci:device:<id>`. */
export const MEMORY_AUDIENCE_PREFIX = "urn:ci:device:";

/** When a token answer gives no `expires_in`: the device sign-in's long-standing default. */
export const DEFAULT_EXPIRES_IN_SECONDS = 900;

/** Tokens longer than this are not decoded (JwtClaims.MaxTokenLength). */
const MAX_TOKEN_LENGTH = 16 * 1024;

/** The longest `expires_in` taken: ten years (TokenReply.MaxExpiresInSeconds). */
const MAX_EXPIRES_IN_SECONDS = 10 * 365 * 86_400;

/** The bytes of base64url text (RFC 4648 section 5), padded or not; null when it is not that. */
function base64UrlDecode(text: string): Uint8Array | null {
  const core = text.replace(/=+$/, "");
  if (!/^[A-Za-z0-9_-]*$/.test(core) || core.length % 4 === 1) return null;
  const base64 =
    core.replace(/-/g, "+").replace(/_/g, "/") +
    "==".slice(0, (4 - (core.length % 4)) % 4);
  try {
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * The payload of a JWS in compact form (`header.payload.signature`) as an object, or null when the
 * token is not one: another kind of token, or a part that is not base64url JSON.
 */
export function jwtPayload(
  token: string | null | undefined,
): Record<string, unknown> | null {
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1]) return null;
  const bytes = base64UrlDecode(parts[1]);
  if (!bytes) return null;
  try {
    const payload: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    return payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** The audiences in a token's `aud` (a string or an array of them); empty when it has none. */
export function jwtAudiences(token: string | null | undefined): string[] {
  const aud = jwtPayload(token)?.aud;
  if (typeof aud === "string") return [aud];
  return Array.isArray(aud)
    ? aud.filter((item): item is string => typeof item === "string")
    : [];
}

/**
 * The `urn:ci:device:<id>` audience of a CI Portal access token: its `aud` is the client id alone,
 * or `[client id, urn:ci:device:<id>]` when the person picked one of their Memories while approving.
 * Null when it names no Memory or is not a JWT (PortalSignIn.MemoryAudienceOf).
 */
export function memoryAudienceOf(
  token: string | null | undefined,
): string | null {
  return (
    jwtAudiences(token).find(
      (audience) =>
        audience.length > MEMORY_AUDIENCE_PREFIX.length &&
        audience.startsWith(MEMORY_AUDIENCE_PREFIX),
    ) ?? null
  );
}

export interface TokenReply {
  accessToken: string;
  /** Null when the answer carried none. */
  refreshToken: string | null;
  /** When the access token runs out, epoch ms on this device's clock. */
  expiresAt: number;
  scope: string | null;
}

/**
 * A 200 answer of an OAuth token endpoint (RFC 6749 section 5.1), as the device grant and the
 * refresh grant give it (TokenReply.TryRead). The expiry counts `expires_in` from `now`, this
 * device's clock, so a skewed clock does not shorten it. Null when the answer carries no access
 * token, or a token type other than Bearer.
 */
export function readTokenReply(body: unknown, now: number): TokenReply | null {
  if (!body || typeof body !== "object") return null;
  const answer = body as Record<string, unknown>;
  const accessToken = answer.access_token;
  const type = answer.token_type;
  if (typeof accessToken !== "string" || !accessToken) return null;
  if (
    type !== undefined &&
    type !== null &&
    (typeof type !== "string" || type.toLowerCase() !== "bearer")
  )
    return null;
  const refresh = answer.refresh_token;
  const scope = answer.scope;
  const expiresIn =
    typeof answer.expires_in === "number" && answer.expires_in > 0
      ? answer.expires_in
      : DEFAULT_EXPIRES_IN_SECONDS;
  return {
    accessToken,
    refreshToken: typeof refresh === "string" && refresh ? refresh : null,
    expiresAt: now + Math.min(expiresIn, MAX_EXPIRES_IN_SECONDS) * 1000,
    scope: typeof scope === "string" && scope.trim() ? scope.trim() : null,
  };
}

/** The OAuth `error` code of a refusal, when it gave one. */
export function oauthError(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const error = (body as Record<string, unknown>).error;
  return typeof error === "string" && error ? error : null;
}
