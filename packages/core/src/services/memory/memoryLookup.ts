import type { HttpReply, HttpTransport } from "../account/httpTransport";
import type { BearerTokenSource } from "../account/portalAccountSession";
import { PORTAL_ORIGIN } from "../account/portalDeviceAuth";
import { MEMORY_AUDIENCE_PREFIX } from "../account/portalTokens";

/**
 * Where the person's Companion Memory is, from the CI Portal (companion-unity: MemoryLookup.cs and
 * PortalMemoryFinder.cs). `GET {portal}/api/users/me/apps?slug=ci-memory&include=self-hosted` with
 * the sign-in's access token answers `{"apps":[{slug, url, deviceName, deviceSlug, resource, reach?,
 * source?, scope?}]}`. A device app's token lists only the one Memory it is addressed to. That one is
 * the entry whose `resource` is the token's `urn:ci:device:<id>` audience.
 *
 * The Portal answers CORS for this route with its own origin only, so it is asked over a native
 * transport and never from a browser (account/httpTransport.ts).
 */

export const APPS_PATH = "/api/users/me/apps";

/** The Portal's slug for Companion Memory; the list needs one. */
export const MEMORY_SLUG = "ci-memory";

/**
 * How the Portal says an app off the public web is reached: `private-vpn`, whose `url` is then the
 * device's address on the person's Private VPN (Tailscale), or `this-machine`, which no other
 * device can reach. Absent for an app on the public web.
 */
export type MemoryReach = "private-vpn" | "this-machine";

/** A Companion Memory the CI Portal lists for the signed-in person. */
export interface PortalMemory {
  /** Memory's gateway, an origin with no trailing slash: GraphQL at `{url}/api/graphql`. */
  url: string;
  /** The name of the device it runs on, for the page; null when the Portal gave none. */
  name: string | null;
  /** `urn:ci:device:<id>`: the audience of a token addressed to this Memory. */
  resource: string;
  /** A Memory the person runs themselves (`source: "self-hosted"`), not on a Hub. */
  selfHosted: boolean;
  /** How it is reached when it is off the public web; null when it is on it. */
  reach: MemoryReach | null;
}

/**
 * Why no Memory came back:
 * - `noMemoryPicked`: the sign-in names none (the person picked no Memory while approving);
 * - `notListed`: the Portal lists none for the account, or not the one the sign-in is for;
 * - `noAddress`: it lists the Memory with no address to reach it at;
 * - `needsNativeApp`: this build cannot ask the Portal (see account/httpTransport.ts);
 * - `signedOut`: there was no token to ask with;
 * - `unauthorized`: the Portal refused the token (HTTP 401) even after a renewal: sign in again;
 * - `unreachable`: no answer from the Portal;
 * - `failed`: another HTTP error, or an answer that could not be read.
 */
export type MemoryLookupFailure =
  | "noMemoryPicked"
  | "notListed"
  | "noAddress"
  | "needsNativeApp"
  | "signedOut"
  | "unauthorized"
  | "unreachable"
  | "failed";

export type MemoryLookupResult =
  | { ok: true; memory: PortalMemory; listed: number }
  | {
      ok: false;
      reason: MemoryLookupFailure;
      /** Why there is none, in words for the page. Never holds a token. */
      error: string;
      /** How many Memories the Portal listed. */
      listed: number;
    };

/** The words for a sign-in that names no Memory: the person picked none while approving. */
export const NO_MEMORY_PICKED =
  "This sign-in is not for a Memory. Sign in again and pick your Memory on the CI Portal's page.";

/** The words for a build that cannot ask the Portal (see account/httpTransport.ts). */
export const PORTAL_LIST_NEEDS_NATIVE =
  "This version of the app can't ask the CI Portal where your Memory is. Use the Android or iOS app.";

function failed(
  reason: MemoryLookupFailure,
  error: string,
  listed = 0,
): MemoryLookupResult {
  return { ok: false, reason, error, listed };
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/** `{portal}/api/users/me/apps?slug=ci-memory&include=self-hosted`. */
export function appsUrl(portalOrigin: string = PORTAL_ORIGIN): string {
  return `${portalOrigin.replace(/\/+$/, "")}${APPS_PATH}?slug=${MEMORY_SLUG}&include=self-hosted`;
}

/**
 * A server's address trimmed, with no trailing slash, query or `/graphql`; null when it is not an
 * absolute http(s) address (CiServerMemories.NormalizeServerUrl). An address with no scheme is https.
 */
export function normalizeServerUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  let text = url.trim();
  if (!text.includes("://")) text = `https://${text}`;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  let address = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
  if (address.toLowerCase().endsWith("/graphql"))
    address = address.slice(0, -"/graphql".length);
  return address.replace(/\/+$/, "");
}

/** The Memory a sign-in addressed to `audience` may read, from the Portal's answer, or why there is none. */
export function parseMemoryLookup(
  body: unknown,
  audience: string | null | undefined,
): MemoryLookupResult {
  if (!audience || !audience.startsWith(MEMORY_AUDIENCE_PREFIX))
    return failed("noMemoryPicked", NO_MEMORY_PICKED);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return failed("failed", "The CI Portal's answer was not JSON.");
  const root = body as Record<string, unknown>;
  if (!("apps" in root))
    return failed("failed", "The CI Portal's answer had no list of apps.");
  const apps = Array.isArray(root.apps) ? root.apps : [];
  for (const item of apps) {
    if (!item || typeof item !== "object") continue;
    const app = item as Record<string, unknown>;
    if (nonEmpty(app.resource)?.trim() !== audience) continue;
    const url = normalizeServerUrl(app.url);
    if (!url)
      return failed(
        "noAddress",
        "The CI Portal lists your Memory with no address it can be reached at. Is it online?",
        apps.length,
      );
    const name = nonEmpty(app.deviceName) ?? nonEmpty(app.deviceSlug);
    const reach =
      app.reach === "private-vpn" || app.reach === "this-machine"
        ? app.reach
        : null;
    return {
      ok: true,
      listed: apps.length,
      memory: {
        url,
        name: name?.trim() ?? null,
        resource: audience,
        selfHosted: app.source === "self-hosted",
        reach,
      },
    };
  }
  return failed(
    "notListed",
    apps.length === 0
      ? "The CI Portal lists no Memory for this account."
      : `The Memory this sign-in is for is not among the ${apps.length} the CI Portal lists for this account. Sign in again and pick it.`,
    apps.length,
  );
}

/** Why the Portal's list could not be had: its `{error}` answer when it gave one, or the status, or the network's reason. */
export function refusedLookup(
  status: number,
  body: unknown,
  networkError?: string,
): MemoryLookupResult {
  if (status === 0)
    return failed(
      "unreachable",
      `Could not reach the CI Portal${networkError ? `: ${networkError}` : "."}`,
    );
  if (status === 401)
    return failed(
      "unauthorized",
      "The CI Portal no longer accepts this sign-in. Sign in again.",
    );
  const root =
    body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const reason = nonEmpty(root?.error) ?? nonEmpty(root?.message);
  return failed(
    "failed",
    `The CI Portal answered HTTP ${status}${reason ? ` (${reason}).` : "."}`,
  );
}

async function tokenOf(
  bearer: BearerTokenSource,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    return (await bearer.getAccessToken({ signal })) || null;
  } catch {
    return null;
  }
}

export interface FindPortalMemoryOptions {
  transport: HttpTransport;
  bearer: BearerTokenSource;
  /** The sign-in's `urn:ci:device:<id>` audience (PortalAccountSession.memoryAudience). */
  audience: string | null;
  portalOrigin?: string;
  signal?: AbortSignal;
}

/**
 * Asks the Portal for the person's Memory with the sign-in's token. A 401 gets one renewal and one
 * retry, as the token source asks. Only over a native transport.
 */
export async function findPortalMemory({
  transport,
  bearer,
  audience,
  portalOrigin = PORTAL_ORIGIN,
  signal,
}: FindPortalMemoryOptions): Promise<MemoryLookupResult> {
  if (!audience) return failed("noMemoryPicked", NO_MEMORY_PICKED);
  if (transport.kind !== "native")
    return failed("needsNativeApp", PORTAL_LIST_NEEDS_NATIVE);
  const url = appsUrl(portalOrigin);
  const ask = (token: string): Promise<HttpReply> =>
    transport.request({
      method: "GET",
      url,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });

  const token = await tokenOf(bearer, signal);
  if (!token) return failed("signedOut", "Not signed in to the CI Portal.");
  let reply = await ask(token);
  if (reply.status === 401) {
    let renewed = false;
    try {
      renewed = await bearer.renewAfterUnauthorized(token, { signal });
    } catch {
      renewed = false;
    }
    const fresh = renewed ? await tokenOf(bearer, signal) : null;
    if (fresh) reply = await ask(fresh);
  }
  if (signal?.aborted) return failed("failed", "Stopped.");
  if (reply.status < 200 || reply.status >= 300)
    return refusedLookup(reply.status, reply.body, reply.networkError);
  return parseMemoryLookup(reply.body, audience);
}
