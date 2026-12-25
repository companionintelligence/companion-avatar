import { afterEach, describe, expect, it } from "vitest";

import type {
  HttpReply,
  HttpRequest,
  HttpTransportKind,
} from "../account/httpTransport";
import {
  accessToken,
  deferred,
  fakeTransport,
  MEMORY_AUDIENCE,
} from "../account/portal.fake";
import { FakeSignIn } from "./memory.fake";
import { MEMORY_TOO_OLD } from "./memoryClient";
import { NO_MEMORY_PICKED } from "./memoryLookup";
import {
  DAY_TRAIL_POINTS,
  HISTORY_NEEDS_NATIVE_APP,
  HISTORY_SIGNED_OUT,
  PortalMemoryHistory,
  summarizePlaces,
} from "./portalMemoryHistory";

const NOW = new Date(2026, 11, 8, 15, 0).getTime();
const APPS_URL =
  "https://hub.ci.computer/api/users/me/apps?slug=ci-memory&include=self-hosted";

const APPS: HttpReply = {
  status: 200,
  body: {
    apps: [
      {
        slug: "ci-memory",
        url: "https://memory.example.com",
        deviceName: "Home server",
        resource: MEMORY_AUDIENCE,
        source: "self-hosted",
      },
    ],
  },
};

function operation(request: HttpRequest): string {
  const { query } = JSON.parse(request.body ?? "{}") as { query?: string };
  return /query (\w+)/.exec(query ?? "")?.[1] ?? "";
}

/** Answers like the Portal and a Memory at 2026.12.5: two days, and a day with two places and a trail. */
function memoryAnswer(request: HttpRequest): HttpReply {
  if (request.url === APPS_URL) return APPS;
  switch (operation(request)) {
    case "CompanionCompassActivityDays":
      return {
        status: 200,
        body: {
          data: {
            activityTimeline: [
              { date: "2026-12-06", count: 2 },
              { date: "2026-12-07", count: 9 },
            ],
          },
        },
      };
    case "CompanionCompassEvents":
      return {
        status: 200,
        body: {
          data: {
            search: {
              totalCount: 3,
              pageInfo: { endCursor: null, hasNextPage: false },
              edges: [
                {
                  node: {
                    id: 1,
                    startTime: "2026-12-07T08:00:00Z",
                    locationName: "Home",
                  },
                },
                {
                  node: {
                    id: 2,
                    startTime: "2026-12-07T09:30:00Z",
                    locationName: "Corner Cafe",
                  },
                },
                {
                  node: {
                    id: 3,
                    startTime: "2026-12-07T18:00:00Z",
                    locationName: "Home",
                  },
                },
              ],
            },
          },
        },
      };
    case "CompanionCompassTrail":
      return {
        status: 200,
        body: {
          data: {
            positionTrack: {
              points: [
                {
                  latitude: 51.5,
                  longitude: -0.12,
                  startTime: "2026-12-07T08:00:00Z",
                },
                {
                  latitude: 51.51,
                  longitude: -0.12,
                  startTime: "2026-12-07T09:30:00Z",
                },
              ],
              totalCount: 2,
              hasNextPage: false,
              bucketSeconds: 0,
            },
          },
        },
      };
    default:
      return {
        status: 400,
        body: { errors: [{ message: "Unknown operation" }] },
      };
  }
}

let history: PortalMemoryHistory | null = null;

function setUp(
  answer: (
    request: HttpRequest,
  ) => HttpReply | Promise<HttpReply> = memoryAnswer,
  kind: HttpTransportKind = "native",
  token: string | null = accessToken("access-1"),
) {
  const transport = fakeTransport(kind, answer);
  const signIn = new FakeSignIn(transport, token);
  history = new PortalMemoryHistory({ signIn, now: () => NOW });
  return { transport, signIn, history };
}

afterEach(() => {
  history?.dispose();
  history = null;
});

describe("PortalMemoryHistory", () => {
  it("finds the Memory through the Portal, then lists the last 30 days with activity", async () => {
    const { transport, history } = setUp();
    expect(history.getSnapshot().status).toBe("idle");
    const seen: string[] = [];
    history.subscribe(() => seen.push(history.getSnapshot().status));

    await history.load();

    expect(seen).toEqual(["finding", "loading", "ready"]);
    expect(history.getSnapshot()).toMatchObject({
      status: "ready",
      memory: {
        name: "Home server",
        host: "memory.example.com",
        reach: null,
        selfHosted: true,
      },
      days: [
        { date: "2026-12-07", count: 9 },
        { date: "2026-12-06", count: 2 },
      ],
    });
    expect(transport.requests.map((request) => request.url)).toEqual([
      APPS_URL,
      "https://memory.example.com/api/graphql",
    ]);
    expect(
      JSON.parse(transport.requests[1].body ?? "").variables,
    ).toMatchObject({
      start: "2026-11-09",
      end: "2026-12-08",
    });

    // Found once per sign-in: a refresh reads the days again without asking the Portal.
    await history.load();
    expect(
      transport.requests.filter((request) => request.url === APPS_URL),
    ).toHaveLength(1);
  });

  it("opens a day: its places in order, and its trail's length and times", async () => {
    const { transport, history } = setUp();
    await history.load();

    await history.openDay("2026-12-07");
    const snapshot = history.getSnapshot();
    expect(snapshot).toMatchObject({
      status: "ready",
      openDay: "2026-12-07",
      dayLoading: false,
    });
    expect(snapshot.day?.places).toEqual([
      { name: "Home", firstMs: Date.UTC(2026, 11, 7, 8), visits: 2 },
      { name: "Corner Cafe", firstMs: Date.UTC(2026, 11, 7, 9, 30), visits: 1 },
    ]);
    expect(snapshot.day?.trail).toMatchObject({
      points: 2,
      startMs: Date.UTC(2026, 11, 7, 8),
      endMs: Date.UTC(2026, 11, 7, 9, 30),
      truncated: false,
    });
    expect(snapshot.day?.trail?.distanceM).toBeCloseTo(1112, -1);
    expect(snapshot.day?.error).toBeNull();

    const trailRequest = transport.requests.find(
      (request) => operation(request) === "CompanionCompassTrail",
    );
    expect(JSON.parse(trailRequest?.body ?? "").variables.input).toMatchObject({
      startTime: new Date(2026, 11, 7).toISOString(),
      endTime: new Date(2026, 11, 8).toISOString(),
      first: DAY_TRAIL_POINTS,
    });

    history.closeDay();
    expect(history.getSnapshot()).toMatchObject({
      status: "ready",
      openDay: null,
      day: null,
    });
  });

  it("is signed out without a sign-in, and reads nothing", async () => {
    const { transport, signIn, history } = setUp();
    signIn.set("signedOut");
    expect(history.getSnapshot()).toMatchObject({
      status: "signedOut",
      message: HISTORY_SIGNED_OUT,
    });
    await history.load();
    expect(history.getSnapshot().status).toBe("signedOut");
    expect(transport.requests).toHaveLength(0);
  });

  it("needs the Android or iOS app in a build that cannot ask the Portal", async () => {
    const { transport, history } = setUp(memoryAnswer, "browser");
    expect(history.getSnapshot()).toMatchObject({
      status: "needsNativeApp",
      message: HISTORY_NEEDS_NATIVE_APP,
    });
    await history.load();
    expect(transport.requests).toHaveLength(0);
  });

  it("has no Memory to read when the sign-in names none, or the Portal lists none", async () => {
    const unpicked = setUp(
      memoryAnswer,
      "native",
      accessToken("access-1", null),
    );
    await unpicked.history.load();
    expect(unpicked.history.getSnapshot()).toMatchObject({
      status: "notFound",
      message: NO_MEMORY_PICKED,
    });
    expect(unpicked.transport.requests).toHaveLength(0);
    unpicked.history.dispose();

    const none = setUp((request) =>
      request.url === APPS_URL
        ? { status: 200, body: { apps: [] } }
        : memoryAnswer(request),
    );
    await none.history.load();
    expect(none.history.getSnapshot()).toMatchObject({
      status: "notFound",
      message: "The CI Portal lists no Memory for this account.",
    });
  });

  it("says the Memory is too old when it refuses the sign-in", async () => {
    const { signIn, history } = setUp((request) =>
      request.url === APPS_URL
        ? APPS
        : {
            status: 200,
            body: {
              data: null,
              errors: [
                {
                  message: "Unauthorized",
                  extensions: { code: "UNAUTHENTICATED" },
                },
              ],
            },
          },
    );
    await history.load();
    expect(history.getSnapshot()).toMatchObject({
      status: "tooOld",
      message: MEMORY_TOO_OLD,
    });
    expect(signIn.renewals).toBe(1);
  });

  it("asks to join the Private VPN when the Memory there does not answer", async () => {
    const { history } = setUp((request) =>
      request.url === APPS_URL
        ? {
            status: 200,
            body: {
              apps: [
                {
                  url: "https://memory.vpn.example.com:8443",
                  resource: MEMORY_AUDIENCE,
                  reach: "private-vpn",
                },
              ],
            },
          }
        : { status: 0, body: null, networkError: "timed out" },
    );
    await history.load();
    expect(history.getSnapshot()).toMatchObject({
      status: "unreachable",
      memory: { reach: "private-vpn", host: "memory.vpn.example.com:8443" },
    });
    expect(history.getSnapshot().message).toContain(
      "Connect this device to your Private VPN",
    );
  });

  it("forgets everything on sign-out, and drops answers that come back after it", async () => {
    const days = deferred<HttpReply>();
    const { signIn, transport, history } = setUp((request) =>
      request.url === APPS_URL ? APPS : days.promise,
    );
    const loading = history.load();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(history.getSnapshot().status).toBe("loading");

    signIn.set("signedOut");
    expect(history.getSnapshot().status).toBe("signedOut");
    days.resolve(
      memoryAnswer({
        method: "POST",
        url: "",
        body: JSON.stringify({ query: "query CompanionCompassActivityDays" }),
      }),
    );
    await loading;
    expect(history.getSnapshot()).toMatchObject({
      status: "signedOut",
      days: [],
    });

    // Signed in again: the Memory is looked up afresh.
    signIn.set("signedIn", accessToken("access-9"));
    expect(history.getSnapshot().status).toBe("idle");
    await history.load();
    expect(
      transport.requests.filter((request) => request.url === APPS_URL),
    ).toHaveLength(2);
    expect(history.getSnapshot().status).toBe("ready");
  });
});

describe("summarizePlaces", () => {
  it("names a place without a name by where it is", () => {
    expect(
      summarizePlaces([
        {
          id: "1",
          title: null,
          startMs: null,
          endMs: null,
          timeUnknown: true,
          eventType: null,
          sourceSystem: null,
          locationName: null,
          latitude: 51.50012,
          longitude: -0.12049,
          previewUrl: null,
          mediaUrl: null,
          mediaContentType: null,
          mediaWidth: 0,
          mediaHeight: 0,
          linksIssuedAt: 0,
        },
      ]),
    ).toEqual([{ name: "Near 51.500, -0.120", firstMs: null, visits: 1 }]);
  });
});
