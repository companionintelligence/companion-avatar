import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";

export const PORTAL_ORIGIN = "https://hub.ci.computer";
// Registered by CI Portal as a public device-grant client and shared with the Unity app.
export const AVATAR_CLIENT_ID = "companion-unity-avatar";
const DEVICE_CODE_URL = `${PORTAL_ORIGIN}/api/auth/device/code`;
const DEVICE_TOKEN_URL = `${PORTAL_ORIGIN}/api/auth/device/token`;
const USERINFO_URL = `${PORTAL_ORIGIN}/api/auth/oauth2/userinfo`;
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

interface DeviceAuthorization {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresIn: number;
  interval: number;
}

export type PortalDevicePrompt = Pick<
  DeviceAuthorization,
  | "userCode"
  | "verificationUri"
  | "verificationUriComplete"
  | "expiresIn"
  | "interval"
>;

export interface PortalProfile {
  subject: string;
  name: string | null;
  email: string | null;
  picture: string | null;
}

export interface PortalDeviceSession {
  accessToken: string;
  expiresAt: number;
  /**
   * The Portal's one-time refresh token (it lasts 7 days and is replaced by each renewal), or null
   * when the answer had none. Only a native shell can use it: see httpTransport.ts.
   */
  refreshToken: string | null;
  /** The scope the Portal granted, space-separated; null when it said none. */
  scope: string | null;
  profile: PortalProfile;
}

interface DeviceCodeResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface UserInfoResponse {
  sub?: string;
  name?: string;
  email?: string;
  picture?: string;
}

export interface LoginProgress {
  readonly prompt: PortalDevicePrompt;
  readonly status: string;
}

function errorMessage(payload: TokenResponse | null, status: number): string {
  switch (payload?.error) {
    case "access_denied":
      return "Sign-in was denied in the Companion Intelligence account page.";
    case "expired_token":
      return "This sign-in code expired. Start again to get a new one.";
    case "slow_down":
      return "Sign-in is being rate limited. Start again in a moment.";
    default:
      return (
        payload?.error_description ||
        payload?.error ||
        `Portal sign-in failed (${status}).`
      );
  }
}

function abortableDelay(
  milliseconds: number,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Sign-in cancelled.", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(new DOMException("Sign-in cancelled.", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
  });
}

async function readJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function requestDeviceCode(
  signal: AbortSignal,
): Promise<DeviceAuthorization> {
  const response = await fetch(DEVICE_CODE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    credentials: "omit",
    cache: "no-store",
    signal,
    body: JSON.stringify({
      client_id: AVATAR_CLIENT_ID,
      scope: "openid profile email",
      device_name: "Companion Avatar",
      device_platform: runtimePlatformName(),
    }),
  });
  const result = await readJson<DeviceCodeResponse & TokenResponse>(response);
  if (
    !response.ok ||
    !result?.device_code ||
    !result.user_code ||
    !result.verification_uri_complete
  ) {
    throw new Error(errorMessage(result, response.status));
  }
  return {
    deviceCode: result.device_code,
    userCode: result.user_code,
    verificationUri: result.verification_uri,
    verificationUriComplete: result.verification_uri_complete,
    expiresIn: Math.max(1, result.expires_in || 300),
    interval: Math.max(1, result.interval || 5),
  };
}

function runtimePlatformName(): string {
  if (Capacitor.isNativePlatform()) {
    return Capacitor.getPlatform() === "ios" ? "iOS" : "Android";
  }
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window)
    return "Desktop";
  if (typeof navigator !== "undefined" && navigator.userAgent.includes("Quest"))
    return "Quest / WebXR";
  return "Web";
}

async function exchangeDeviceCode(
  deviceCode: string,
  signal: AbortSignal,
): Promise<TokenResponse> {
  const response = await fetch(DEVICE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    credentials: "omit",
    cache: "no-store",
    signal,
    body: JSON.stringify({
      grant_type: DEVICE_GRANT,
      device_code: deviceCode,
      client_id: AVATAR_CLIENT_ID,
    }),
  });
  const result = await readJson<TokenResponse>(response);
  if (response.ok && result?.access_token) return result;
  if (result?.error === "authorization_pending")
    return { error: "authorization_pending" };
  if (result?.error === "slow_down") return { error: "slow_down" };
  throw new Error(errorMessage(result, response.status));
}

async function readProfile(
  accessToken: string,
  signal: AbortSignal,
): Promise<PortalProfile> {
  const response = await fetch(USERINFO_URL, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    credentials: "omit",
    cache: "no-store",
    signal,
  });
  const result = await readJson<UserInfoResponse & TokenResponse>(response);
  if (!response.ok || !result?.sub)
    throw new Error(errorMessage(result, response.status));
  return {
    subject: result.sub,
    name: result.name || null,
    email: result.email || null,
    picture: result.picture || null,
  };
}

/**
 * Signs the app in with the Portal's RFC 8628 device grant. The tokens stay in
 * the returned in-memory session and never enter browser storage or prefs; the
 * account session (portalAccountSession.ts) decides what it keeps.
 */
export async function signInWithPortalDeviceCode(
  signal: AbortSignal,
  onProgress: (progress: LoginProgress) => void,
): Promise<PortalDeviceSession> {
  const code = await requestDeviceCode(signal);
  const prompt: PortalDevicePrompt = {
    userCode: code.userCode,
    verificationUri: code.verificationUri,
    verificationUriComplete: code.verificationUriComplete,
    expiresIn: code.expiresIn,
    interval: code.interval,
  };
  onProgress({ prompt, status: "Waiting for approval in the Portal." });
  const expiresAt = Date.now() + code.expiresIn * 1000;
  let intervalMs = code.interval * 1000;

  while (Date.now() < expiresAt) {
    await abortableDelay(intervalMs, signal);
    const token = await exchangeDeviceCode(code.deviceCode, signal);
    if (token.error === "slow_down") {
      intervalMs += 5_000;
      onProgress({
        prompt,
        status: "The Portal asked this app to slow polling.",
      });
      continue;
    }
    if (token.error === "authorization_pending") continue;
    if (!token.access_token)
      throw new Error("The Portal did not return an access token.");
    const profile = await readProfile(token.access_token, signal);
    return {
      accessToken: token.access_token,
      expiresAt: Date.now() + Math.max(1, token.expires_in || 900) * 1000,
      refreshToken:
        typeof token.refresh_token === "string" && token.refresh_token
          ? token.refresh_token
          : null,
      scope:
        typeof token.scope === "string" && token.scope.trim()
          ? token.scope.trim()
          : null,
      profile,
    };
  }
  throw new Error("This sign-in code expired. Start again to get a new one.");
}

/** Open the Portal approval page in the device's system browser where available. */
export async function openPortalApprovalPage(url: string): Promise<void> {
  let approval: URL;
  try {
    approval = new URL(url);
  } catch {
    throw new Error("The Portal approval URL is not valid.");
  }
  if (
    approval.origin !== PORTAL_ORIGIN ||
    approval.pathname !== "/device" ||
    !approval.searchParams.has("user_code")
  )
    throw new Error("The Portal approval URL is not valid.");
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url, presentationStyle: "fullscreen" });
    return;
  }
  // With noopener/noreferrer, browsers intentionally return null even when
  // the tab opened. The UI keeps a manual-code link as a reliable fallback.
  window.open(url, "_blank", "noopener,noreferrer");
}
