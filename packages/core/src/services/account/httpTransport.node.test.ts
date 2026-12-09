import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capacitor = vi.hoisted(() => ({ native: false, request: vi.fn() }));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => capacitor.native,
    getPlatform: () => (capacitor.native ? "android" : "web"),
  },
  CapacitorHttp: { request: capacitor.request },
}));

import {
  browserTransport,
  capacitorTransport,
  defaultHttpTransport,
} from "./httpTransport";
import {
  PORTAL_REFRESH_URL,
  PortalAccountSession,
} from "./portalAccountSession";
import { accessToken, deviceSession } from "./portal.fake";

beforeEach(() => {
  capacitor.native = false;
  capacitor.request.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("defaultHttpTransport", () => {
  it("is native HTTP in the Android and iOS apps and fetch everywhere else", () => {
    expect(defaultHttpTransport()).toBe(browserTransport);
    capacitor.native = true;
    expect(defaultHttpTransport()).toBe(capacitorTransport);
    expect(capacitorTransport.kind).toBe("native");
    expect(browserTransport.kind).toBe("browser");
  });
});

describe("capacitorTransport", () => {
  it("sends the encoded body through CapacitorHttp.request and reads a JSON answer", async () => {
    capacitor.request.mockResolvedValue({
      status: 200,
      data: '{"ok":true}',
      headers: {},
      url: "",
    });

    const reply = await capacitorTransport.request({
      method: "POST",
      url: "https://portal.example.com/token",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=refresh_token&refresh_token=r",
      timeoutMs: 5000,
    });

    expect(reply).toEqual({ status: 200, body: { ok: true } });
    expect(capacitor.request).toHaveBeenCalledWith({
      method: "POST",
      url: "https://portal.example.com/token",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      data: "grant_type=refresh_token&refresh_token=r",
      connectTimeout: 5000,
      readTimeout: 5000,
      responseType: "text",
    });
  });

  it("takes an answer the plugin already parsed, and any HTTP status", async () => {
    capacitor.request.mockResolvedValue({
      status: 401,
      data: { error: "invalid_token" },
      headers: {},
      url: "",
    });
    await expect(
      capacitorTransport.request({
        method: "GET",
        url: "https://memory.example.com/",
      }),
    ).resolves.toEqual({
      status: 401,
      body: { error: "invalid_token" },
    });
  });

  it("answers status 0 when no answer came", async () => {
    capacitor.request.mockRejectedValue(
      new Error("The Internet connection appears to be offline."),
    );
    await expect(
      capacitorTransport.request({
        method: "GET",
        url: "https://memory.example.com/",
      }),
    ).resolves.toEqual({
      status: 0,
      body: null,
      networkError: "The Internet connection appears to be offline.",
    });
  });
});

describe("browserTransport", () => {
  it("fetches without cookies and reads the answer", async () => {
    const fetch = vi.fn(
      async () => new Response('{"apps":[]}', { status: 200 }),
    );
    vi.stubGlobal("fetch", fetch);

    await expect(
      browserTransport.request({
        method: "GET",
        url: "https://portal.example.com/apps",
      }),
    ).resolves.toEqual({
      status: 200,
      body: { apps: [] },
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://portal.example.com/apps",
      expect.objectContaining({ method: "GET", credentials: "omit" }),
    );
  });

  it("answers status 0 when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    await expect(
      browserTransport.request({
        method: "GET",
        url: "https://portal.example.com/",
      }),
    ).resolves.toEqual({
      status: 0,
      body: null,
      networkError: "Failed to fetch",
    });
  });
});

describe("the sign-in with the default transport", () => {
  it("renews through CapacitorHttp in a native shell, never through fetch", async () => {
    vi.useFakeTimers();
    capacitor.native = true;
    const fetch = vi.fn(async () => {
      throw new Error("fetch must not carry a refresh");
    });
    vi.stubGlobal("fetch", fetch);
    capacitor.request.mockResolvedValue({
      status: 200,
      data: {
        access_token: accessToken("access-2"),
        token_type: "Bearer",
        expires_in: 3600,
        refresh_token: "refresh-2",
      },
      headers: {},
      url: "",
    });
    const session = new PortalAccountSession({
      signIn: async () => deviceSession({ expiresAt: Date.now() + 30_000 }),
    });

    await session.signIn();
    await expect(session.getAccessToken()).resolves.toBe(
      accessToken("access-2"),
    );
    expect(capacitor.request).toHaveBeenCalledTimes(1);
    expect(capacitor.request.mock.calls[0][0]).toMatchObject({
      method: "POST",
      url: PORTAL_REFRESH_URL,
    });
    expect(fetch).not.toHaveBeenCalled();
    session.signOut();
  });

  it("never posts a refresh from a browser, where the Portal would spend the token and hide the answer", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const session = new PortalAccountSession({
      signIn: async () => deviceSession({ expiresAt: Date.now() + 30_000 }),
    });

    await session.signIn();
    expect(session.getSnapshot().renews).toBe(false);
    await expect(session.getAccessToken()).resolves.toBe(
      accessToken("access-1"),
    );
    await expect(
      session.renewAfterUnauthorized(accessToken("access-1")),
    ).resolves.toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.getSnapshot().status).toBe("expired");
    expect(fetch).not.toHaveBeenCalled();
    expect(capacitor.request).not.toHaveBeenCalled();
  });
});
