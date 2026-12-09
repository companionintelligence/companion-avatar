import { describe, expect, it } from "vitest";

import type { HttpReply, HttpRequest } from "../account/httpTransport";
import {
  accessToken,
  fakeTransport,
  MEMORY_AUDIENCE,
} from "../account/portal.fake";
import { FakeSignIn } from "./memory.fake";
import {
  MEMORY_SIGNED_OUT,
  MEMORY_TOO_OLD,
  PortalMemoryClient,
} from "./memoryClient";
import type { PortalMemory } from "./memoryLookup";

const MEMORY: PortalMemory = {
  url: "https://memory.example.com",
  name: "Home server",
  resource: MEMORY_AUDIENCE,
  selfHosted: false,
  reach: null,
};

const DAYS: HttpReply = {
  status: 200,
  body: { data: { activityTimeline: [{ date: "2026-12-07", count: 4 }] } },
};
const REFUSED: HttpReply = {
  status: 200,
  body: {
    data: null,
    errors: [
      { message: "Unauthorized", extensions: { code: "UNAUTHENTICATED" } },
    ],
  },
};

function bearerOf(request: HttpRequest): string | undefined {
  return request.headers?.Authorization;
}

function setUp(
  answer: (request: HttpRequest) => HttpReply,
  memory: PortalMemory = MEMORY,
) {
  const transport = fakeTransport("native", answer);
  const signIn = new FakeSignIn(transport);
  const client = new PortalMemoryClient(memory, signIn, transport, () => 1000);
  return { transport, signIn, client };
}

describe("PortalMemoryClient", () => {
  it("posts GraphQL to the Memory's gateway with the sign-in as a bearer token", async () => {
    const { transport, client } = setUp(() => DAYS);

    await expect(
      client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toEqual({
      value: [{ date: "2026-12-07", count: 4 }],
      error: null,
      problem: null,
    });
    expect(transport.requests).toHaveLength(1);
    const [request] = transport.requests;
    expect(request).toMatchObject({
      method: "POST",
      url: "https://memory.example.com/api/graphql",
    });
    expect(request.headers).toEqual({
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${accessToken("access-1")}`,
    });
    expect(JSON.parse(request.body ?? "")).toMatchObject({
      variables: {
        start: "2026-11-09",
        end: "2026-12-08",
        filters: { includeTypes: ["event"] },
      },
    });
  });

  it("renews once after a 401 and retries with the new token", async () => {
    const { transport, signIn, client } = setUp((request) =>
      bearerOf(request) === `Bearer ${accessToken("access-2")}`
        ? DAYS
        : { status: 401, body: null },
    );
    signIn.renewTo = accessToken("access-2");

    const reading = await client.activityDays("2026-11-09", "2026-12-08");
    expect(reading.problem).toBeNull();
    expect(signIn.renewals).toBe(1);
    expect(transport.requests.map(bearerOf)).toEqual([
      `Bearer ${accessToken("access-1")}`,
      `Bearer ${accessToken("access-2")}`,
    ]);
  });

  it("treats UNAUTHENTICATED in a 200 as a refused token", async () => {
    const { transport, signIn, client } = setUp((request) =>
      bearerOf(request) === `Bearer ${accessToken("access-2")}`
        ? DAYS
        : REFUSED,
    );
    signIn.renewTo = accessToken("access-2");

    await expect(
      client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toMatchObject({ problem: null });
    expect(signIn.renewals).toBe(1);
    expect(transport.requests).toHaveLength(2);
  });

  it("says the Memory is too old when it refuses the renewed token, and does not renew for it again", async () => {
    const { transport, signIn, client } = setUp(() => REFUSED);
    signIn.renewTo = accessToken("access-2");

    await expect(
      client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toEqual({
      value: null,
      error: MEMORY_TOO_OLD,
      problem: "refused",
    });
    expect(MEMORY_TOO_OLD).toContain(
      "This Memory needs version 2026.12.5 or later",
    );
    expect(signIn.renewals).toBe(1);
    expect(transport.requests).toHaveLength(2);

    // The same refused token goes again, so an updated Memory can take it, but costs no renewal.
    await expect(
      client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toMatchObject({ problem: "refused" });
    expect(signIn.renewals).toBe(1);
    expect(transport.requests).toHaveLength(3);
    expect(bearerOf(transport.requests[2])).toBe(
      `Bearer ${accessToken("access-2")}`,
    );
  });

  it("says the Memory is too old when it forbids a history question", async () => {
    const { signIn, client } = setUp(() => ({ status: 403, body: null }));
    await expect(client.trail(0, 1000)).resolves.toMatchObject({
      problem: "refused",
      error: MEMORY_TOO_OLD,
    });
    expect(signIn.renewals).toBe(0);

    const forbidden = setUp(() => ({
      status: 200,
      body: {
        data: null,
        errors: [
          { message: "Not in scope", extensions: { code: "FORBIDDEN" } },
        ],
      },
    }));
    await expect(forbidden.client.trail(0, 1000)).resolves.toMatchObject({
      problem: "refused",
    });
  });

  it("asks to join the Private VPN when a Memory there does not answer", async () => {
    const { client } = setUp(
      () => ({ status: 0, body: null, networkError: "timed out" }),
      {
        ...MEMORY,
        url: "https://memory.vpn.example.com:8443",
        reach: "private-vpn",
      },
    );
    await expect(
      client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toEqual({
      value: null,
      problem: "unreachable",
      error:
        "Your Memory is on your Private VPN, at memory.vpn.example.com:8443. Connect this device to your Private VPN, then try again.",
    });
  });

  it("does not try a Memory set to This machine only", async () => {
    const { transport, client } = setUp(() => DAYS, {
      ...MEMORY,
      reach: "this-machine",
    });
    await expect(
      client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toMatchObject({ problem: "unreachable" });
    expect(transport.requests).toHaveLength(0);
  });

  it("sends nothing when signed out", async () => {
    const transport = fakeTransport("native", () => DAYS);
    const client = new PortalMemoryClient(
      MEMORY,
      new FakeSignIn(transport, null),
      transport,
    );
    await expect(
      client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toEqual({
      value: null,
      error: MEMORY_SIGNED_OUT,
      problem: "signedOut",
    });
    expect(transport.requests).toHaveLength(0);
  });

  it.each([
    [502, "Bad gateway"],
    [504, ""],
    // Cloudflare's answer when the tunnel's Hub is offline (seen 8 December 2026).
    [530, "error code: 1033"],
  ])("calls a Memory that a proxy answered for (HTTP %i) unreachable, so it can be tried again", async (status, body) => {
    const { client } = setUp(() => ({ status, body }));
    await expect(
      client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toEqual({
      value: null,
      error: `Couldn't reach your Memory at memory.example.com: it did not answer (HTTP ${status}). Its Hub may be off or offline.`,
      problem: "unreachable",
    });
  });

  it("keeps Memory's own error when it answers a gateway status with one", async () => {
    const { client } = setUp(() => ({
      status: 503,
      body: { errors: [{ message: "Memory is starting up" }] },
    }));
    await expect(
      client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toEqual({
      value: null,
      error: "Memory is starting up",
      problem: "failed",
    });
  });

  it("reports other failures, and keeps a partial answer with its error", async () => {
    const broken = setUp(() => ({ status: 500, body: "Internal error" }));
    await expect(
      broken.client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toEqual({
      value: null,
      error: "Your Memory answered HTTP 500.",
      problem: "failed",
    });

    const partial = setUp(() => ({
      status: 200,
      body: {
        data: { activityTimeline: [] },
        errors: [{ message: "Timeline is incomplete" }],
      },
    }));
    await expect(
      partial.client.activityDays("2026-11-09", "2026-12-08"),
    ).resolves.toEqual({
      value: [],
      error: "Timeline is incomplete",
      problem: null,
    });
  });

  it("reads a day, a place search, one event, and fresh links", async () => {
    const { transport, client } = setUp((request) => {
      const { query } = JSON.parse(request.body ?? "{}") as { query: string };
      if (query.includes("CompanionCompassRefreshMedia"))
        return {
          status: 200,
          body: {
            data: {
              refreshMediaUrls: ["https://memory.example.com/f/1?sig=2"],
            },
          },
        };
      if (query.includes("CompanionCompassEvent("))
        return {
          status: 200,
          body: {
            data: { event: { id: "e-1", startTime: "2026-12-07T10:00:00Z" } },
          },
        };
      return {
        status: 200,
        body: {
          data: {
            search: {
              edges: [
                { node: { id: "e-1", startTime: "2026-12-07T10:00:00Z" } },
              ],
            },
          },
        },
      };
    });

    await expect(client.dayEvents(0, 1000)).resolves.toMatchObject({
      value: { events: [{ id: "e-1" }] },
    });
    await expect(client.search("park")).resolves.toMatchObject({
      value: { events: [{ linksIssuedAt: 1000 }] },
    });
    await expect(client.event("e-1")).resolves.toMatchObject({
      value: { id: "e-1" },
    });
    await expect(
      client.refreshMedia(["https://memory.example.com/f/1?sig=1"]),
    ).resolves.toMatchObject({
      value: ["https://memory.example.com/f/1?sig=2"],
    });
    await expect(client.hereBefore(51.5, -0.12)).resolves.toMatchObject({
      value: { places: [] },
    });
    expect(transport.requests).toHaveLength(5);
  });
});
