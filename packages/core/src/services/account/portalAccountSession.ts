import {
  defaultHttpTransport,
  type HttpReply,
  type HttpTransport,
} from "./httpTransport";
import {
  AVATAR_CLIENT_ID,
  PORTAL_ORIGIN,
  signInWithPortalDeviceCode,
  type LoginProgress,
  type PortalDevicePrompt,
  type PortalDeviceSession,
  type PortalProfile,
} from "./portalDeviceAuth";
import {
  memoryAudienceOf,
  oauthError,
  readTokenReply,
  REFRESH_MARGIN_MS,
  REFRESH_TIMEOUT_MS,
  RETRY_AFTER_FAILURE_MS,
} from "./portalTokens";
import {
  MemoryTokenStore,
  validTokens,
  type PortalTokens,
  type PortalTokenStore,
} from "./portalTokenStore";

/** The Portal's token route, for the refresh grant (RFC 6749 section 6). Called only over a native transport. */
export const PORTAL_REFRESH_URL = `${PORTAL_ORIGIN}/api/auth/oauth2/token`;

/** After renewals keep failing with the tokens kept, the background retry waits at most this long. */
const MAX_RETRY_DELAY_MS = 5 * 60_000;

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
  /** A line for the page: why sign-in failed or ended, or, while signed in, why the last renewal failed. */
  message: string | null;
  /** While signed in: when the access token runs out (epoch ms). Null otherwise. */
  expiresAt: number | null;
  /** While signed in: true when this build renews the sign-in by itself before it runs out (a native shell). */
  renews: boolean;
}

/** What one renewal came to (PortalSignIn's Outcome). */
export type RenewalOutcome =
  | "renewed"
  | "unreachable"
  | "signInNeeded"
  | "failed"
  | "superseded"
  | "notTried";

export interface WaitOptions {
  /** Ends this caller's wait (an AbortError). A renewal already sent goes on: the Portal may have spent the refresh token. */
  signal?: AbortSignal;
}

/**
 * Where Memory and Portal calls get the access token they send as `Authorization: Bearer`
 * (Compass's IBearerTokenSource).
 */
export interface BearerTokenSource {
  /** The access token, renewed first when it is about to run out; null when signed out, or when it ran out and could not be renewed. */
  getAccessToken(options?: WaitOptions): Promise<string | null>;
  /**
   * A call sent with `refusedToken` came back 401. True when there is another token to retry with
   * (renewed now, or one that replaced it meanwhile); false when there is nothing better to send.
   */
  renewAfterUnauthorized(
    refusedToken: string,
    options?: WaitOptions,
  ): Promise<boolean>;
}

type SignIn = (
  signal: AbortSignal,
  onProgress: (progress: LoginProgress) => void,
) => Promise<PortalDeviceSession>;

export interface PortalAccountSessionOptions {
  /** How a refresh is sent; read when needed. Default: native HTTP in the Android and iOS apps, `fetch` elsewhere. */
  transport?: () => HttpTransport;
  /** Where the tokens are kept. Default: memory only ({@link MemoryTokenStore}). */
  store?: PortalTokenStore;
  /** The device grant. Default: {@link signInWithPortalDeviceCode}. */
  signIn?: SignIn;
  /** This device's clock, epoch ms. */
  now?: () => number;
}

const INITIAL_STATE: PortalAccountSnapshot = {
  status: "signedOut",
  profile: null,
  devicePrompt: null,
  message: null,
  expiresAt: null,
  renews: false,
};

export const SIGN_IN_ENDED =
  "Your sign-in has ended. Sign in again to use your account.";
export const SIGN_IN_EXPIRED =
  "Your sign-in expired. Sign in again to use your account.";

function describeReply(reply: HttpReply): string {
  if (reply.status === 0) return reply.networkError || "no answer";
  const error = oauthError(reply.body);
  return error ? `HTTP ${reply.status}, ${error}` : `HTTP ${reply.status}`;
}

function waitFor<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted)
    return Promise.reject(new DOMException("Stopped waiting.", "AbortError"));
  return new Promise<T>((resolve, reject) => {
    const abort = () =>
      reject(new DOMException("Stopped waiting.", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}

/**
 * The person's CI Portal sign-in: the device grant (portalDeviceAuth.ts), then the access token's
 * renewal with its refresh token, by Companion Compass's rules (companion-unity, PortalSignIn.cs):
 *
 * - Each refresh token works once. A renewal keeps the new pair in the store before the new access
 *   token is handed out; only one renewal runs at a time, and callers who need one meanwhile wait
 *   for the same answer; a caller who stops waiting does not stop it.
 * - The access token is renewed when it has {@link REFRESH_MARGIN_MS} left: in the background, and
 *   on demand when a call needs it.
 * - The Portal refusing the refresh token (`invalid_grant`, `invalid_client`) ends the sign-in, with
 *   a line saying so. Any other failure keeps both tokens and tries again after
 *   {@link RETRY_AFTER_FAILURE_MS}, then less often.
 * - Signing out forgets both tokens here; the Portal is not called, and its tokens run out on their own.
 *
 * Renewal needs a native transport (the Android and iOS apps). In a browser, and in the desktop
 * app until it has an HTTP plugin, the Portal's CORS rules would let a refresh spend the refresh
 * token and hide the answer (httpTransport.ts). Those builds keep the behaviour they had: the
 * refresh token is not even kept, and the sign-in ends when its access token runs out, an hour on.
 *
 * Neither the profile nor a token is written to web storage or native preferences; where they are
 * kept is the {@link PortalTokenStore}'s business, memory by default. No token is ever logged.
 */
export class PortalAccountSession implements BearerTokenSource {
  private snapshot: PortalAccountSnapshot = INITIAL_STATE;
  private tokens: PortalTokens | null = null;
  private controller: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private renewal: Promise<RenewalOutcome> | null = null;
  /** Renewals that failed in a row with the tokens kept, for the background retry's delay. */
  private failures = 0;
  /** The refresh token whose last renewal failed, and when the next may be sent. */
  private retryFor: string | null = null;
  private retryAt = 0;
  /** Store writes, in order: a sign-out's clear never lands before the save it follows. */
  private storeQueue: Promise<void> = Promise.resolve();
  private store: PortalTokenStore;
  private readonly transport: () => HttpTransport;
  private readonly runSignIn: SignIn;
  private readonly now: () => number;
  private readonly listeners = new Set<() => void>();

  constructor(options: PortalAccountSessionOptions = {}) {
    this.transport = options.transport ?? defaultHttpTransport;
    this.store = options.store ?? new MemoryTokenStore();
    this.runSignIn = options.signIn ?? signInWithPortalDeviceCode;
    this.now = options.now ?? Date.now;
  }

  getSnapshot = (): PortalAccountSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** True when this build can renew a sign-in and ask the Portal for the person's Memory: its transport is native. */
  get canRenew(): boolean {
    return this.transport().kind === "native";
  }

  /** The transport Portal calls go through: what this build has (httpTransport.ts). */
  httpTransport(): HttpTransport {
    return this.transport();
  }

  /**
   * The Memory this sign-in may read: the access token's `urn:ci:device:<id>` audience, present when
   * the person picked one of their Memories while approving. Null when signed out or none was picked.
   */
  memoryAudience(): string | null {
    return this.tokens ? memoryAudienceOf(this.tokens.accessToken) : null;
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
      const session = await this.runSignIn(
        controller.signal,
        (progress: LoginProgress) => {
          this.publish({
            ...INITIAL_STATE,
            status: "pending",
            devicePrompt: progress.prompt,
            message: progress.status,
          });
        },
      );
      if (controller.signal.aborted) return;
      const tokens: PortalTokens = {
        accessToken: session.accessToken,
        // A build that cannot renew does not keep the refresh token at all: there it would only be
        // something for a page script to take.
        refreshToken: this.canRenew ? session.refreshToken : null,
        expiresAt: session.expiresAt,
        scope: session.scope,
        profile: session.profile,
      };
      this.tokens = tokens;
      await this.persist(tokens);
      if (this.tokens !== tokens) return;
      this.publishSignedIn(null);
      this.schedule();
    } catch (error) {
      if (controller.signal.aborted) return;
      this.clearSession();
      this.publish({
        ...INITIAL_STATE,
        status: "error",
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

  /** Forgets both tokens here and in the store. The Portal is not called: its tokens run out on their own. */
  signOut(): void {
    this.cancel();
  }

  /**
   * Keeps the tokens in `store` from now on (the native secure-storage seam: see portalTokenStore.ts)
   * and carries on a sign-in it holds, unless one was made meanwhile. A sign-in this build cannot
   * renew is carried on only while its access token lasts.
   */
  async useTokenStore(store: PortalTokenStore): Promise<void> {
    this.store = store;
    let saved: PortalTokens | null;
    try {
      saved = validTokens(await store.load());
    } catch {
      saved = null;
    }
    if (this.tokens || this.controller || this.store !== store || !saved)
      return;
    const tokens: PortalTokens = {
      ...saved,
      refreshToken: this.canRenew ? saved.refreshToken : null,
    };
    if (!this.renewable(tokens) && tokens.expiresAt <= this.now()) {
      void this.clearStore();
      return;
    }
    this.tokens = tokens;
    this.publishSignedIn(null);
    this.schedule();
  }

  // ── Bearer for Memory and Portal calls ──────────────────────────────────────────────────────

  async getAccessToken(options: WaitOptions = {}): Promise<string | null> {
    const tokens = this.tokens;
    if (!tokens) return null;
    if (!this.dueForRenewal(tokens)) return tokens.accessToken;
    if (!this.renewable(tokens)) return this.usableToken();
    await waitFor(this.renew(), options.signal);
    return this.usableToken();
  }

  async renewAfterUnauthorized(
    refusedToken: string,
    options: WaitOptions = {},
  ): Promise<boolean> {
    const tokens = this.tokens;
    if (!tokens) return false;
    if (tokens.accessToken !== refusedToken) return true;
    if (!this.renewable(tokens)) return false;
    const outcome = await waitFor(this.renew(), options.signal);
    if (outcome === "renewed") return this.tokens !== null;
    if (outcome !== "superseded") return false;
    // Signed out, or in again, while the renewal was out: a token other than the refused one is worth the retry.
    const current = this.tokens?.accessToken;
    return Boolean(current) && current !== refusedToken;
  }

  // ── Renewal ─────────────────────────────────────────────────────────────────────────────────

  private renewable(tokens: PortalTokens): boolean {
    return tokens.refreshToken !== null && this.canRenew;
  }

  private dueForRenewal(tokens: PortalTokens): boolean {
    return this.now() >= tokens.expiresAt - REFRESH_MARGIN_MS;
  }

  /** The access token kept now, unless it has run out. */
  private usableToken(): string | null {
    const tokens = this.tokens;
    return tokens && this.now() < tokens.expiresAt ? tokens.accessToken : null;
  }

  /** The renewal under way, or a new one for the sign-in kept now: never two at once. */
  private renew(): Promise<RenewalOutcome> {
    if (this.renewal) return this.renewal;
    const tokens = this.tokens;
    if (!tokens || !tokens.refreshToken || !this.canRenew)
      return Promise.resolve("notTried");
    const refreshToken = tokens.refreshToken;
    // Waiting out a failure of this very refresh token: no request yet.
    if (this.now() < this.retryAt && refreshToken === this.retryFor)
      return Promise.resolve("notTried");
    const renewal: Promise<RenewalOutcome> = this.renewOnce(
      refreshToken,
    ).finally(() => {
      if (this.renewal === renewal) this.renewal = null;
    });
    this.renewal = renewal;
    return renewal;
  }

  private async renewOnce(presented: string): Promise<RenewalOutcome> {
    let reply: HttpReply;
    try {
      reply = await this.transport().request({
        method: "POST",
        url: PORTAL_REFRESH_URL,
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: presented,
          client_id: AVATAR_CLIENT_ID,
        }).toString(),
        timeoutMs: REFRESH_TIMEOUT_MS,
      });
    } catch {
      reply = { status: 0, body: null, networkError: "no answer" };
    }
    const current = this.tokens;
    // Signed out, or in again, while the renewal was out: its answer is for nobody now.
    if (!current || current.refreshToken !== presented) return "superseded";

    if (reply.status === 200) {
      const read = readTokenReply(reply.body, this.now());
      if (!read)
        return this.failed(
          "failed",
          presented,
          "The CI Portal's answer to renewing your sign-in was not usable. Trying again later.",
        );
      const next: PortalTokens = {
        ...current,
        accessToken: read.accessToken,
        // RFC 6749 section 6: without a new refresh token, the one presented stays good.
        refreshToken: read.refreshToken ?? presented,
        expiresAt: read.expiresAt,
        scope: read.scope ?? current.scope,
      };
      // Kept before the new access token is handed out: the presented refresh token is spent, and
      // the new one is the only way back. Until then the session holds the old pair, and no other
      // renewal can start, since this one is still the one under way.
      await this.persist(next);
      if (this.tokens !== current) return "superseded";
      this.tokens = next;
      this.failures = 0;
      this.retryFor = null;
      this.retryAt = 0;
      this.publishSignedIn(null);
      this.schedule();
      return "renewed";
    }

    const error = oauthError(reply.body);
    if (
      (reply.status === 400 || reply.status === 401) &&
      (error === "invalid_grant" || error === "invalid_client")
    ) {
      this.endSession(SIGN_IN_ENDED);
      return "signInNeeded";
    }
    const transient =
      reply.status === 0 ||
      reply.status === 408 ||
      reply.status === 429 ||
      reply.status >= 500;
    return transient
      ? this.failed(
          "unreachable",
          presented,
          `Couldn't reach the CI Portal to renew your sign-in (${describeReply(reply)}). Trying again shortly.`,
        )
      : this.failed(
          "failed",
          presented,
          `The CI Portal refused to renew your sign-in (${describeReply(reply)}). Trying again later.`,
        );
  }

  /** A renewal failed with both tokens kept: say so, and try again later. */
  private failed(
    outcome: "unreachable" | "failed",
    presented: string,
    message: string,
  ): RenewalOutcome {
    this.failures += 1;
    this.retryFor = presented;
    this.retryAt = this.now() + RETRY_AFTER_FAILURE_MS;
    this.publishSignedIn(message);
    this.schedule();
    return outcome;
  }

  /** The Portal refused the refresh token: both tokens are dropped, and the page says why. */
  private endSession(message: string): void {
    const profile = this.tokens?.profile ?? null;
    this.clearSession();
    this.publish({ ...INITIAL_STATE, status: "expired", profile, message });
  }

  /** A sign-in this build cannot renew has run out: the behaviour every build had before renewal. */
  private expire(): void {
    const profile = this.tokens?.profile ?? null;
    this.clearSession();
    this.publish({
      ...INITIAL_STATE,
      status: "expired",
      profile,
      message: SIGN_IN_EXPIRED,
    });
  }

  /** Arms the one timer: the next background renewal or, when this build cannot renew, the sign-in's end. */
  private schedule(): void {
    this.clearTimer();
    const tokens = this.tokens;
    if (!tokens) return;
    const now = this.now();
    if (this.renewable(tokens)) {
      const backoff =
        this.failures > 0
          ? Math.min(
              RETRY_AFTER_FAILURE_MS * 2 ** (this.failures - 1),
              MAX_RETRY_DELAY_MS,
            )
          : 0;
      const delay = Math.max(
        0,
        tokens.expiresAt - REFRESH_MARGIN_MS - now,
        backoff,
      );
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.renew().then((outcome) => {
          // Not sent (waiting out a failure): look again later rather than never.
          if (outcome === "notTried" && this.tokens && this.timer === null)
            this.schedule();
        });
      }, delay);
      return;
    }
    this.timer = setTimeout(
      () => {
        this.timer = null;
        this.expire();
      },
      Math.max(0, tokens.expiresAt - now),
    );
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  // ── State ───────────────────────────────────────────────────────────────────────────────────

  private cancelPending(): void {
    this.controller?.abort();
    this.controller = null;
  }

  /** Forgets the sign-in here and in the store; a renewal still out has its answer dropped. */
  private clearSession(): void {
    this.clearTimer();
    const hadTokens = this.tokens !== null;
    this.tokens = null;
    this.renewal = null;
    this.failures = 0;
    this.retryFor = null;
    this.retryAt = 0;
    if (hadTokens) void this.clearStore();
  }

  private persist(tokens: PortalTokens): Promise<void> {
    const store = this.store;
    this.storeQueue = this.storeQueue
      .then(() => store.save(tokens))
      .catch(() => {
        // The pair stays in memory, which is all a store failure can cost: a sign-in that does not
        // outlive the app. Nothing about the tokens is logged.
        console.warn(
          "[portal sign-in] the token store could not keep the sign-in",
        );
      });
    return this.storeQueue;
  }

  private clearStore(): Promise<void> {
    const store = this.store;
    this.storeQueue = this.storeQueue
      .then(() => store.clear())
      .catch(() => {
        console.warn(
          "[portal sign-in] the token store could not forget the sign-in",
        );
      });
    return this.storeQueue;
  }

  private publishSignedIn(message: string | null): void {
    const tokens = this.tokens;
    if (!tokens) return;
    this.publish({
      status: "signedIn",
      profile: tokens.profile,
      devicePrompt: null,
      message,
      expiresAt: tokens.expiresAt,
      renews: this.renewable(tokens),
    });
  }

  private publish(snapshot: PortalAccountSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}

/** The app's one sign-in. */
export const portalAccountSession = new PortalAccountSession();
