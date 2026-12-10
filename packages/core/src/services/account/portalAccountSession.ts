import {
  signInWithPortalDeviceCode,
  type LoginProgress,
  type PortalDevicePrompt,
  type PortalProfile,
} from "./portalDeviceAuth";

export type PortalAccountStatus =
  | "signedOut"
  | "starting"
  | "pending"
  | "signedIn"
  | "expired"
  | "error";

export interface PortalAccountSnapshot {
  status: PortalAccountStatus;
  profile: PortalProfile | null;
  devicePrompt: PortalDevicePrompt | null;
  message: string | null;
}

const INITIAL_STATE: PortalAccountSnapshot = {
  status: "signedOut",
  profile: null,
  devicePrompt: null,
  message: null,
};

/** Runtime-only OIDC session. Neither profile nor tokens are written to web storage or native preferences. */
class PortalAccountSession {
  private snapshot: PortalAccountSnapshot = INITIAL_STATE;
  private accessToken: string | null = null;
  private expiresAt = 0;
  private controller: AbortController | null = null;
  private expiryTimer: number | null = null;
  private readonly listeners = new Set<() => void>();

  getSnapshot = (): PortalAccountSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getAccessToken(): string | null {
    return this.expiresAt > Date.now() ? this.accessToken : null;
  }

  async signIn(): Promise<void> {
    this.cancelPending();
    this.clearSession();
    const controller = new AbortController();
    this.controller = controller;
    this.publish({
      ...INITIAL_STATE,
      status: "starting",
      message: "Requesting a sign-in code…",
    });

    try {
      const session = await signInWithPortalDeviceCode(
        controller.signal,
        (progress: LoginProgress) => {
          this.publish({
            status: "pending",
            profile: null,
            devicePrompt: progress.prompt,
            message: progress.status,
          });
        },
      );
      if (controller.signal.aborted) return;
      this.accessToken = session.accessToken;
      this.expiresAt = session.expiresAt;
      this.publish({
        status: "signedIn",
        profile: session.profile,
        devicePrompt: null,
        message: null,
      });
      this.expiryTimer = window.setTimeout(
        () => {
          this.accessToken = null;
          this.expiresAt = 0;
          this.expiryTimer = null;
          this.publish({
            status: "expired",
            profile: session.profile,
            devicePrompt: null,
            message: "Your sign-in expired. Sign in again to continue.",
          });
        },
        Math.max(0, session.expiresAt - Date.now()),
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      this.accessToken = null;
      this.expiresAt = 0;
      this.publish({
        status: "error",
        profile: null,
        devicePrompt: null,
        message:
          error instanceof Error
            ? error.message
            : "Could not sign in to Companion Intelligence.",
      });
    } finally {
      if (this.controller === controller) this.controller = null;
    }
  }

  cancel(): void {
    this.cancelPending();
    this.clearSession();
    this.publish(INITIAL_STATE);
  }

  signOut(): void {
    this.cancel();
  }

  private cancelPending(): void {
    this.controller?.abort();
    this.controller = null;
  }

  private clearSession(): void {
    if (this.expiryTimer !== null) window.clearTimeout(this.expiryTimer);
    this.expiryTimer = null;
    this.accessToken = null;
    this.expiresAt = 0;
  }

  private publish(snapshot: PortalAccountSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}

export const portalAccountSession = new PortalAccountSession();
