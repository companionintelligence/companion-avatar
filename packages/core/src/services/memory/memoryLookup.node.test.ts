import { describe, expect, it } from "vitest";

import {
  accessToken,
  fakeTransport,
  MEMORY_AUDIENCE,
} from "../account/portal.fake";
import { FakeSignIn } from "./memory.fake";
import {
  appsUrl,
  findPortalMemory,
  NO_MEMORY_PICKED,
  normalizeServerUrl,
  parseMemoryLookup,
  PORTAL_LIST_NEEDS_NATIVE,
  refusedLookup,
} from "./memoryLookup";

const memoryApp = (overrides: Record<string, unknown> = {}) => ({
  slug: "ci-memory",
  url: "https://memory.example.com",
  deviceName: "Home server",
  deviceSlug: "home-server",
  resource: MEMORY_AUDIENCE,
  ...overrides,
});

describe("normalizeServerUrl", () => {
  it("keeps an origin and path, without a trailing slash, query or /graphql", () => {
    expect(normalizeServerUrl("https://memory.example.com/")).toBe(
      "https://memory.example.com",
    );
    expect(normalizeServerUrl(" memory.example.com:8443/base/ ")).toBe(
      "https://memory.example.com:8443/base",
    );
    expect(normalizeServerUrl("https://memory.example.com/GraphQL?x=1")).toBe(
      "https://memory.example.com",
    );
    expect(normalizeServerUrl("http://memory.example.com/api/graphql/")).toBe(
      "http://memory.example.com/api",
    );
  });

  it("refuses what is not an http(s) address", () => {
    expect(normalizeServerUrl("ftp://memory.example.com")).toBeNull();
    expect(normalizeServerUrl("")).toBeNull();
    expect(normalizeServerUrl(42)).toBeNull();
    expect(normalizeServerUrl("https://")).toBeNull();
  });
});

describe("parseMemoryLookup", () => {
  it("picks the Memory whose resource is the token's audience", () => {
    const result = parseMemoryLookup(
      {
        apps: [
          memoryApp({
            resource: "urn:ci:device:other",
            url: "https://other.example.com",
          }),
          memoryApp({
            resource: ` ${MEMORY_AUDIENCE} `,
            url: "https://memory.vpn.example.com:8443/",
            deviceName: "",
            reach: "private-vpn",
            source: "self-hosted",
          }),
        ],
      },
      MEMORY_AUDIENCE,
    );
    expect(result).toEqual({
      ok: true,
      listed: 2,
      memory: {
        url: "https://memory.vpn.example.com:8443",
        name: "home-server",
        resource: MEMORY_AUDIENCE,
        selfHosted: true,
        reach: "private-vpn",
      },
    });
  });

  it("says why there is no Memory to read", () => {
    expect(parseMemoryLookup({ apps: [memoryApp()] }, null)).toMatchObject({
      ok: false,
      reason: "noMemoryPicked",
      error: NO_MEMORY_PICKED,
    });
    expect(parseMemoryLookup({ apps: [] }, MEMORY_AUDIENCE)).toMatchObject({
      reason: "notListed",
      error: "The CI Portal lists no Memory for this account.",
    });
    expect(
      parseMemoryLookup(
        {
          apps: [
            memoryApp({ resource: "urn:ci:device:a" }),
            memoryApp({ resource: "urn:ci:device:b" }),
          ],
        },
        MEMORY_AUDIENCE,
      ),
    ).toMatchObject({
      reason: "notListed",
      listed: 2,
      error:
        "The Memory this sign-in is for is not among the 2 the CI Portal lists for this account. Sign in again and pick it.",
    });
    expect(
      parseMemoryLookup({ apps: [memoryApp({ url: "" })] }, MEMORY_AUDIENCE),
    ).toMatchObject({
      reason: "noAddress",
      error:
        "The CI Portal lists your Memory with no address it can be reached at. Is it online?",
    });
    expect(parseMemoryLookup("<html>", MEMORY_AUDIENCE)).toMatchObject({
      reason: "failed",
    });
    expect(parseMemoryLookup({ items: [] }, MEMORY_AUDIENCE)).toMatchObject({
      reason: "failed",
      error: "The CI Portal's answer had no list of apps.",
    });
  });
});

describe("refusedLookup", () => {
  it("names the refusal", () => {
    expect(refusedLookup(401, null)).toMatchObject({ reason: "unauthorized" });
    expect(refusedLookup(0, null, "offline")).toMatchObject({
      reason: "unreachable",
      error: "Could not reach the CI Portal: offline",
    });
    expect(refusedLookup(500, { error: "internal" })).toMatchObject({
      reason: "failed",
      error: "The CI Portal answered HTTP 500 (internal).",
    });
  });
});

describe("findPortalMemory", () => {
  it("asks the Portal for the Memory with the sign-in, over native HTTP", async () => {
    const transport = fakeTransport("native", () => ({
      status: 200,
      body: { apps: [memoryApp()] },
    }));
    const signIn = new FakeSignIn(transport);

    const result = await findPortalMemory({
      transport,
      bearer: signIn,
      audience: MEMORY_AUDIENCE,
    });

    expect(result).toMatchObject({
      ok: true,
      memory: { url: "https://memory.example.com", name: "Home server" },
    });
    expect(transport.requests).toEqual([
      {
        method: "GET",
        url: "https://hub.ci.computer/api/users/me/apps?slug=ci-memory&include=self-hosted",
        headers: {
          Authorization: `Bearer ${accessToken("access-1")}`,
          Accept: "application/json",
        },
      },
    ]);
    expect(appsUrl("https://portal.example.com/")).toBe(
      "https://portal.example.com/api/users/me/apps?slug=ci-memory&include=self-hosted",
    );
  });

  it("never asks from a browser, where the Portal does not allow it", async () => {
    const transport = fakeTransport("browser", () => ({
      status: 200,
      body: { apps: [memoryApp()] },
    }));
    const result = await findPortalMemory({
      transport,
      bearer: new FakeSignIn(transport),
      audience: MEMORY_AUDIENCE,
    });
    expect(result).toMatchObject({
      ok: false,
      reason: "needsNativeApp",
      error: PORTAL_LIST_NEEDS_NATIVE,
    });
    expect(transport.requests).toHaveLength(0);
  });

  it("renews once after a 401 and asks again with the new token", async () => {
    const transport = fakeTransport("native", (request) =>
      request.headers?.Authorization === `Bearer ${accessToken("access-2")}`
        ? { status: 200, body: { apps: [memoryApp()] } }
        : { status: 401, body: { error: "invalid_token" } },
    );
    const signIn = new FakeSignIn(transport);
    signIn.renewTo = accessToken("access-2");

    await expect(
      findPortalMemory({
        transport,
        bearer: signIn,
        audience: MEMORY_AUDIENCE,
      }),
    ).resolves.toMatchObject({
      ok: true,
    });
    expect(signIn.renewals).toBe(1);
    expect(transport.requests).toHaveLength(2);
  });

  it("reports a sign-in the Portal still refuses", async () => {
    const transport = fakeTransport("native", () => ({
      status: 401,
      body: null,
    }));
    const signIn = new FakeSignIn(transport);

    await expect(
      findPortalMemory({
        transport,
        bearer: signIn,
        audience: MEMORY_AUDIENCE,
      }),
    ).resolves.toMatchObject({
      ok: false,
      reason: "unauthorized",
      error: "The CI Portal no longer accepts this sign-in. Sign in again.",
    });
    expect(signIn.renewals).toBe(1);
    expect(transport.requests).toHaveLength(1);
  });

  it("sends nothing without a sign-in or a Memory picked", async () => {
    const transport = fakeTransport("native");
    const signIn = new FakeSignIn(transport, null);
    await expect(
      findPortalMemory({
        transport,
        bearer: signIn,
        audience: MEMORY_AUDIENCE,
      }),
    ).resolves.toMatchObject({
      reason: "signedOut",
    });
    await expect(
      findPortalMemory({ transport, bearer: signIn, audience: null }),
    ).resolves.toMatchObject({
      reason: "noMemoryPicked",
    });
    expect(transport.requests).toHaveLength(0);
  });
});
