import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HttpReply, HttpRequest } from "./httpTransport";
import {
  PORTAL_REFRESH_URL,
  PortalAccountSession,
  SIGN_IN_ENDED,
  SIGN_IN_EXPIRED,
  type PortalAccountSessionOptions,
} from "./portalAccountSession";
import { AVATAR_CLIENT_ID, type PortalDeviceSession } from "./portalDeviceAuth";
import { REFRESH_MARGIN_MS, RETRY_AFTER_FAILURE_MS } from "./portalTokens";
import {
  MemoryTokenStore,
  type PortalTokens,
  type PortalTokenStore,
} from "./portalTokenStore";
import {
  accessToken,
  deferred,
  deviceSession,
  fakeTransport,
  PROFILE,
  type FakeTransport,
} from "./portal.fake";

const HOUR = 3_600_000;

/** The Portal's answer to a refresh, as it gives one. */
function renewed(
  label: string,
  refresh: string | null = `refresh-${label}`,
): HttpReply {
  return {
    status: 200,
    body: {
      access_token: accessToken(`access-${label}`),
      token_type: "Bearer",
      expires_in: 3600,
      ...(refresh ? { refresh_token: refresh } : {}),
      scope: "openid profile email history",
    },
  };
}

/** A store that records what it was given, and can hold a save back until the test lets it go. */
class RecordingStore implements PortalTokenStore {
  saved: PortalTokens | null = null;
  saves: PortalTokens[] = [];
  clears = 0;
  gate: Promise<void> | null = null;

  async load(): Promise<PortalTokens | null> {
    return this.saved;
  }

  async save(tokens: PortalTokens): Promise<void> {
    if (this.gate) await this.gate;
    this.saved = tokens;
    this.saves.push(tokens);
  }

  async clear(): Promise<void> {
    this.saved = null;
    this.clears += 1;
  }
}

let session: PortalAccountSession | null = null;

function start(
  transport: FakeTransport,
  signedIn: PortalDeviceSession = deviceSession(),
  options: PortalAccountSessionOptions = {},
): PortalAccountSession {
  session = new PortalAccountSession({
    transport: () => transport,
    signIn: async () => signedIn,
    now: () => Date.now(),
    ...options,
  });
  return session;
}

function refreshBody(request: HttpRequest): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(request.body ?? ""));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
});

afterEach(() => {
  session?.signOut();
  session = null;
  vi.useRealTimers();
});

describe("PortalAccountSession in a native shell", () => {
  it("keeps the refresh token and renews 60 s before the access token runs out", async () => {
    const transport = fakeTransport("native", () => renewed("2"));
    const store = new RecordingStore();
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + HOUR }),
      { store },
    );

    await account.signIn();
    expect(account.getSnapshot()).toMatchObject({
      status: "signedIn",
      renews: true,
      profile: PROFILE,
    });
    expect(store.saved?.refreshToken).toBe("refresh-1");

    await vi.advanceTimersByTimeAsync(HOUR - REFRESH_MARGIN_MS - 1);
    expect(transport.requests).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(transport.requests).toHaveLength(1);
    const [request] = transport.requests;
    expect(request.method).toBe("POST");
    expect(request.url).toBe(PORTAL_REFRESH_URL);
    expect(request.url).toBe("https://hub.ci.computer/api/auth/oauth2/token");
    expect(request.headers?.["Content-Type"]).toBe(
      "application/x-www-form-urlencoded",
    );
    expect(refreshBody(request)).toEqual({
      grant_type: "refresh_token",
      refresh_token: "refresh-1",
      client_id: AVATAR_CLIENT_ID,
    });

    await expect(account.getAccessToken()).resolves.toBe(
      accessToken("access-2"),
    );
    expect(store.saved).toMatchObject({
      accessToken: accessToken("access-2"),
      refreshToken: "refresh-2",
    });
    expect(account.getSnapshot().expiresAt).toBe(Date.now() + HOUR);
    expect(transport.requests).toHaveLength(1);
  });

  it("runs one renewal at a time: callers who need one meanwhile share its answer", async () => {
    const answer = deferred<HttpReply>();
    const transport = fakeTransport("native", () => answer.promise);
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + 30_000 }),
    );
    await account.signIn();

    const tokens = Promise.all([
      account.getAccessToken(),
      account.getAccessToken(),
      account.renewAfterUnauthorized(accessToken("access-1")),
      account.getAccessToken(),
    ]);
    await vi.advanceTimersByTimeAsync(0);
    expect(transport.requests).toHaveLength(1);

    answer.resolve(renewed("2"));
    await expect(tokens).resolves.toEqual([
      accessToken("access-2"),
      accessToken("access-2"),
      true,
      accessToken("access-2"),
    ]);
    expect(transport.requests).toHaveLength(1);
  });

  it("keeps the new pair in the store before it hands out the new access token", async () => {
    const transport = fakeTransport("native", () => renewed("2"));
    const store = new RecordingStore();
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + 30_000 }),
      { store },
    );
    await account.signIn();

    const gate = deferred<void>();
    store.gate = gate.promise;
    let handedOut: string | null | undefined;
    const pending = account.getAccessToken().then((token) => {
      handedOut = token;
      return token;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(transport.requests).toHaveLength(1);
    expect(handedOut).toBeUndefined();
    expect(store.saved?.refreshToken).toBe("refresh-1");

    // Another caller while the pair is being kept waits for the same renewal: it gets neither the
    // new token before the store has it, nor a second request.
    let secondHandedOut: string | null | undefined;
    const second = account.getAccessToken().then((token) => {
      secondHandedOut = token;
      return token;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(secondHandedOut).toBeUndefined();
    expect(handedOut).toBeUndefined();

    gate.resolve();
    await expect(pending).resolves.toBe(accessToken("access-2"));
    await expect(second).resolves.toBe(accessToken("access-2"));
    expect(store.saves.at(-1)).toMatchObject({
      accessToken: accessToken("access-2"),
      refreshToken: "refresh-2",
    });
    expect(transport.requests).toHaveLength(1);
  });

  it("keeps the presented refresh token when the answer brings none (RFC 6749 section 6)", async () => {
    const transport = fakeTransport("native", () => renewed("2", null));
    const store = new RecordingStore();
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + 30_000 }),
      { store },
    );
    await account.signIn();

    await expect(account.getAccessToken()).resolves.toBe(
      accessToken("access-2"),
    );
    expect(store.saved?.refreshToken).toBe("refresh-1");
  });

  it("ends the sign-in with a clear message when the Portal refuses the refresh token", async () => {
    const transport = fakeTransport("native", () => ({
      status: 400,
      body: {
        error: "invalid_grant",
        error_description: "refresh token was used",
      },
    }));
    const store = new RecordingStore();
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + 30_000 }),
      { store },
    );
    await account.signIn();

    await expect(account.getAccessToken()).resolves.toBeNull();
    expect(account.getSnapshot()).toMatchObject({
      status: "expired",
      message: SIGN_IN_ENDED,
      profile: PROFILE,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(store.saved).toBeNull();
    await expect(
      account.renewAfterUnauthorized(accessToken("access-1")),
    ).resolves.toBe(false);
    expect(transport.requests).toHaveLength(1);
  });

  it("keeps both tokens when the Portal cannot be reached, and tries again later", async () => {
    let answers = 0;
    const transport = fakeTransport("native", () => {
      answers += 1;
      return answers === 1 ? { status: 503, body: null } : renewed("2");
    });
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + 30_000 }),
    );
    await account.signIn();

    // Not yet run out: the old token is still good to send.
    await expect(account.getAccessToken()).resolves.toBe(
      accessToken("access-1"),
    );
    expect(account.getSnapshot()).toMatchObject({
      status: "signedIn",
      renews: true,
    });
    expect(account.getSnapshot().message).toBe(
      "Couldn't reach the CI Portal to renew your sign-in (HTTP 503). Trying again shortly.",
    );

    // While it waits out the failure, a caller gets the old token and no request goes out.
    await expect(account.getAccessToken()).resolves.toBe(
      accessToken("access-1"),
    );
    expect(transport.requests).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(RETRY_AFTER_FAILURE_MS);
    expect(transport.requests).toHaveLength(2);
    expect(refreshBody(transport.requests[1]).refresh_token).toBe("refresh-1");
    await expect(account.getAccessToken()).resolves.toBe(
      accessToken("access-2"),
    );
    expect(account.getSnapshot().message).toBeNull();
  });

  it("keeps the sign-in when the answer to a renewal is not usable", async () => {
    const transport = fakeTransport("native", () => ({
      status: 200,
      body: { access_token: "x", token_type: "mac", expires_in: 3600 },
    }));
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + 30_000 }),
    );
    await account.signIn();

    await expect(account.getAccessToken()).resolves.toBe(
      accessToken("access-1"),
    );
    expect(account.getSnapshot()).toMatchObject({
      status: "signedIn",
      message:
        "The CI Portal's answer to renewing your sign-in was not usable. Trying again later.",
    });
  });

  it("drops the answer to a renewal that comes back after signing out", async () => {
    const answer = deferred<HttpReply>();
    const transport = fakeTransport("native", () => answer.promise);
    const store = new RecordingStore();
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + 30_000 }),
      { store },
    );
    await account.signIn();

    const pending = account.getAccessToken();
    await vi.advanceTimersByTimeAsync(0);
    account.signOut();
    answer.resolve(renewed("2"));

    await expect(pending).resolves.toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    expect(account.getSnapshot().status).toBe("signedOut");
    expect(store.saved).toBeNull();
    expect(
      store.saves.some((saved) => saved.refreshToken === "refresh-2"),
    ).toBe(false);
  });

  it("renews after a 401 only for the token in use, and only once for it", async () => {
    const transport = fakeTransport("native", () => renewed("2"));
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + HOUR }),
    );
    await account.signIn();

    // A token that has been replaced already: retry with the current one, no request.
    await expect(
      account.renewAfterUnauthorized(accessToken("older")),
    ).resolves.toBe(true);
    expect(transport.requests).toHaveLength(0);

    await expect(
      account.renewAfterUnauthorized(accessToken("access-1")),
    ).resolves.toBe(true);
    expect(transport.requests).toHaveLength(1);
    await expect(account.getAccessToken()).resolves.toBe(
      accessToken("access-2"),
    );

    // The refused token is no longer the one in use: nothing more to renew for it.
    await expect(
      account.renewAfterUnauthorized(accessToken("access-1")),
    ).resolves.toBe(true);
    expect(transport.requests).toHaveLength(1);
  });

  it("goes on renewing when a caller stops waiting", async () => {
    const answer = deferred<HttpReply>();
    const transport = fakeTransport("native", () => answer.promise);
    const store = new RecordingStore();
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + 30_000 }),
      { store },
    );
    await account.signIn();

    const controller = new AbortController();
    const waiting = account.getAccessToken({ signal: controller.signal });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    const stopped = await waiting.catch((error: unknown) => error);
    expect((stopped as DOMException).name).toBe("AbortError");

    answer.resolve(renewed("2"));
    await vi.advanceTimersByTimeAsync(0);
    expect(store.saved?.refreshToken).toBe("refresh-2");
    await expect(account.getAccessToken()).resolves.toBe(
      accessToken("access-2"),
    );
    expect(transport.requests).toHaveLength(1);
  });

  it("carries on a sign-in a token store kept", async () => {
    const transport = fakeTransport("native", () => renewed("2"));
    const store = new MemoryTokenStore();
    await store.save({
      accessToken: accessToken("kept"),
      refreshToken: "refresh-kept",
      expiresAt: Date.now() + HOUR,
      scope: "history",
      profile: PROFILE,
    });
    const account = start(transport);

    await account.useTokenStore(store);
    expect(account.getSnapshot()).toMatchObject({
      status: "signedIn",
      renews: true,
    });
    expect(account.memoryAudience()).toBe("urn:ci:device:memory-1");
    await expect(account.getAccessToken()).resolves.toBe(accessToken("kept"));
    expect(transport.requests).toHaveLength(0);
  });
});

describe("PortalAccountSession in a browser", () => {
  it("keeps no refresh token, never posts a refresh, and ends the sign-in when the token runs out", async () => {
    const transport = fakeTransport("browser", () => renewed("2"));
    const store = new RecordingStore();
    const account = start(
      transport,
      deviceSession({ expiresAt: Date.now() + HOUR }),
      { store },
    );

    await account.signIn();
    expect(account.getSnapshot()).toMatchObject({
      status: "signedIn",
      renews: false,
    });
    expect(store.saved?.refreshToken).toBeNull();

    // Inside the margin: the token is still good, and no renewal is tried.
    await vi.advanceTimersByTimeAsync(HOUR - REFRESH_MARGIN_MS + 1);
    await expect(account.getAccessToken()).resolves.toBe(
      accessToken("access-1"),
    );
    await expect(
      account.renewAfterUnauthorized(accessToken("access-1")),
    ).resolves.toBe(false);

    await vi.advanceTimersByTimeAsync(REFRESH_MARGIN_MS);
    expect(account.getSnapshot()).toMatchObject({
      status: "expired",
      message: SIGN_IN_EXPIRED,
    });
    await expect(account.getAccessToken()).resolves.toBeNull();
    expect(transport.requests).toHaveLength(0);
  });

  it("does not carry on a kept sign-in that has run out", async () => {
    const transport = fakeTransport("browser");
    const store = new RecordingStore();
    store.saved = {
      accessToken: accessToken("kept"),
      refreshToken: "refresh-kept",
      expiresAt: Date.now() - 1,
      scope: null,
      profile: PROFILE,
    };
    const account = start(transport);

    await account.useTokenStore(store);
    expect(account.getSnapshot().status).toBe("signedOut");
    await vi.advanceTimersByTimeAsync(0);
    expect(store.saved).toBeNull();
    expect(transport.requests).toHaveLength(0);
  });
});

describe("PortalAccountSession sign-in", () => {
  it("reports a failed sign-in and keeps nothing", async () => {
    const store = new RecordingStore();
    session = new PortalAccountSession({
      transport: () => fakeTransport("native"),
      store,
      signIn: async () => {
        throw new Error("The sign-in code expired. Start again.");
      },
    });

    await session.signIn();
    expect(session.getSnapshot()).toMatchObject({
      status: "error",
      message: "The sign-in code expired. Start again.",
    });
    await expect(session.getAccessToken()).resolves.toBeNull();
    expect(store.saved).toBeNull();
  });
});
