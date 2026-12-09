/**
 * A sign-in for tests of Companion Memory read with a CI Portal sign-in, whose tokens and renewals a
 * test sets.
 */
import type { HttpTransport } from "../account/httpTransport";
import type { PortalAccountStatus } from "../account/portalAccountSession";
import { accessToken } from "../account/portal.fake";
import type { MemorySignIn } from "./portalMemoryHistory";

/**
 * A sign-in for Memory tests: signed in with `token` (null: signed out); a renewal gives
 * `renewTo` when it is set and fails otherwise.
 */
export class FakeSignIn implements MemorySignIn {
  status: PortalAccountStatus = "signedIn";
  token: string | null;
  renewTo: string | null = null;
  renewals = 0;
  transport: HttpTransport;
  private readonly listeners = new Set<() => void>();
  private snapshot: { status: PortalAccountStatus };

  constructor(
    transport: HttpTransport,
    token: string | null = accessToken("access-1"),
  ) {
    this.transport = transport;
    this.token = token;
    this.snapshot = { status: this.status };
  }

  getSnapshot = (): { status: PortalAccountStatus } => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  memoryAudience(): string | null {
    if (!this.token) return null;
    const payload = JSON.parse(
      atob(this.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    ) as {
      aud?: string | string[];
    };
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    return audiences.find((aud) => aud?.startsWith("urn:ci:device:")) ?? null;
  }

  httpTransport(): HttpTransport {
    return this.transport;
  }

  async getAccessToken(): Promise<string | null> {
    return this.status === "signedIn" ? this.token : null;
  }

  async renewAfterUnauthorized(refusedToken: string): Promise<boolean> {
    if (this.token !== refusedToken) return true;
    this.renewals += 1;
    if (!this.renewTo) return false;
    this.token = this.renewTo;
    this.renewTo = null;
    return true;
  }

  /** Changes the sign-in as the account session would, and tells the listeners. */
  set(status: PortalAccountStatus, token: string | null = this.token): void {
    this.status = status;
    this.token = status === "signedIn" ? token : null;
    this.snapshot = { status };
    for (const listener of this.listeners) listener();
  }
}
