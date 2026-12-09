import { Capacitor, CapacitorHttp } from "@capacitor/core";

/**
 * How the app sends the CI Portal and Companion Memory requests that a web view's CORS rules would
 * block, or worse, half allow.
 *
 * - `native`: the request leaves through the app's own HTTP stack, outside the web view, so no CORS
 *   applies. On Android and iOS that is Capacitor's `CapacitorHttp.request`, called directly. The
 *   `CapacitorHttp` setting in capacitor.config.ts stays off: turning it on patches `window.fetch`
 *   for the whole app, and the streamed chat reads `fetch` response bodies as they arrive.
 * - `browser`: `fetch` from the web view, under the page origin's CORS rules.
 *
 * Why the difference matters. The production Portal answers CORS for this app's origins on the
 * device grant (`/api/auth/device/code`, `/api/auth/device/token`) and the profile route
 * (`/api/auth/oauth2/userinfo`) only. Its token route (`/api/auth/oauth2/token`) and the list of
 * the person's apps (`/api/users/me/apps`) name only the Portal's own origin. A refresh is a form
 * POST, a "simple" request with no preflight: the Portal would receive it, spend the refresh token
 * (each one works once) and answer with a new pair the browser then hides from the page. The
 * person would be signed out by the attempt. So nothing here sends either request over a
 * `browser` transport: callers check `kind` first. When the Portal allows those routes for the
 * app's origins, the check can be widened.
 *
 * Tauri (desktop): no HTTP plugin is installed, so the desktop app gets the `browser` transport and
 * behaves as the website does. The seam: a transport over `@tauri-apps/plugin-http`'s `fetch`, which
 * runs in Rust outside the web view's CORS, reporting `kind: 'native'`, returned by
 * {@link defaultHttpTransport} when `isDesktopShell()` (config/nativeShell.ts). It needs the plugin in
 * apps/desktop (Cargo.toml, package.json and the Rust builder), a capability that scopes it to the
 * Portal and the Memory hosts, and a review of the app's content security policy. None of that is
 * added here.
 */
export type HttpTransportKind = "native" | "browser";

export interface HttpRequest {
  method: "GET" | "POST";
  url: string;
  headers?: Record<string, string>;
  /** Already encoded: JSON text or a form-encoded string, so both transports send it as it is. */
  body?: string;
  /** Gives up after this long with status 0. Default {@link DEFAULT_TIMEOUT_MS}. */
  timeoutMs?: number;
}

export interface HttpReply {
  /** The HTTP status; 0 when no answer came (offline, a name that does not resolve, refused, timed out). */
  status: number;
  /** The answer parsed as JSON when it is JSON, else its text; null when it was empty or never came. */
  body: unknown;
  /** Why no answer came, when `status` is 0. It never holds the request's headers or body. */
  networkError?: string;
}

export interface HttpTransport {
  readonly kind: HttpTransportKind;
  request(request: HttpRequest): Promise<HttpReply>;
}

export const DEFAULT_TIMEOUT_MS = 20_000;

/** JSON when the text is JSON, else the text itself; null for an empty answer. */
export function readBody(text: string | null | undefined): unknown {
  if (text === null || text === undefined || text.trim() === "") return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function describeError(error: unknown): string {
  const text =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "no answer";
  return (text || "no answer").slice(0, 200);
}

/** `fetch` from the web view, with no cookies: the website, the desktop app and the tests' default. */
export const browserTransport: HttpTransport = {
  kind: "browser",
  async request({
    method,
    url,
    headers,
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method,
        headers,
        body,
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
      });
      return { status: response.status, body: readBody(await response.text()) };
    } catch (error) {
      return {
        status: 0,
        body: null,
        networkError: controller.signal.aborted
          ? "timed out"
          : describeError(error),
      };
    } finally {
      clearTimeout(timer);
    }
  },
};

/**
 * Capacitor's native HTTP on Android and iOS. The plugin ships in `@capacitor/core` and is
 * registered whatever capacitor.config.ts says; that setting only decides whether `fetch` is patched.
 * It answers every HTTP status and rejects only when no answer came. Its `data` is already parsed
 * when the answer says it is JSON, and text otherwise.
 */
export const capacitorTransport: HttpTransport = {
  kind: "native",
  async request({
    method,
    url,
    headers,
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  }) {
    try {
      const response = await CapacitorHttp.request({
        method,
        url,
        headers,
        data: body,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        responseType: "text",
      });
      const data: unknown = response.data;
      return {
        status: response.status,
        body: typeof data === "string" ? readBody(data) : (data ?? null),
      };
    } catch (error) {
      return { status: 0, body: null, networkError: describeError(error) };
    }
  },
};

/**
 * The transport this build has: native HTTP inside the Android and iOS apps, `fetch` everywhere
 * else (the website, the desktop app until it has an HTTP plugin, visionOS). Read at call time.
 */
export function defaultHttpTransport(): HttpTransport {
  return Capacitor.isNativePlatform() ? capacitorTransport : browserTransport;
}
