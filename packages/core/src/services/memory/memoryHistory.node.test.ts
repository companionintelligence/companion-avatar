import { describe, expect, it } from "vitest";

import {
  activityDaysRequest,
  addDays,
  boundingBox,
  dayEventsRequest,
  dayWindow,
  DOCUMENTS,
  EVENT_FIELDS,
  eventRequest,
  haversineDistanceM,
  hereBeforeRequest,
  localDay,
  parseActivityDays,
  parseEvent,
  parseEvents,
  parseHereBefore,
  parseIso,
  parseRefreshedLinks,
  parseTrail,
  placeNamePattern,
  readErrors,
  refreshMediaRequest,
  saysUnauthenticated,
  searchRequest,
  trailRequest,
  withinRadius,
} from "./memoryHistory";

const norm = (text: string) => text.split(/\s+/).filter(Boolean).join(" ");

const FIELDS =
  "id title startTime endTime eventType sourceSystem locationName locationCoordinates timeSource previewUrl mediaUrl mediaContentType mediaWidth mediaHeight";
const PAGE = `totalCount pageInfo { endCursor hasNextPage } edges { node { ... on EventType { ${FIELDS} } } }`;

/**
 * Companion Compass's documents (companion-unity, MemoryHistory.cs), whitespace collapsed. Memory's
 * `history` scope allows exactly these; a field added here that is not there gets the whole
 * document refused.
 */
const COMPASS_DOCUMENTS: Record<string, string> = {
  CompanionCompassActivityDays:
    "query CompanionCompassActivityDays($start: String!, $end: String!, $filters: ActivityTimelineFiltersInput) { activityTimeline(start: $start, end: $end, filters: $filters) { date count } }",
  CompanionCompassEvents: `query CompanionCompassEvents($input: SearchInput!) { search(input: $input) { ${PAGE} } }`,
  CompanionCompassHereBefore: `query CompanionCompassHereBefore($input: SearchInput!, $lat: Float!, $lon: Float!, $radiusMeters: Float!, $placeLimit: Int!) { search(input: $input) { ${PAGE} } places: placesNear(latitude: $lat, longitude: $lon, radiusMeters: $radiusMeters, limit: $placeLimit) { distanceMeters place { id name latitude longitude placeKind } } }`,
  CompanionCompassSearch: `query CompanionCompassSearch($input: SearchInput!) { search(input: $input) { ${PAGE} } }`,
  CompanionCompassEvent: `query CompanionCompassEvent($id: ID!) { event(id: $id) { ${FIELDS} } }`,
  CompanionCompassTrail:
    "query CompanionCompassTrail($input: PositionTrackInput) { positionTrack(input: $input) { points { latitude longitude startTime endTime } totalCount hasNextPage bucketSeconds } }",
  CompanionCompassRefreshMedia:
    "query CompanionCompassRefreshMedia($urls: [String!]!) { refreshMediaUrls(urls: $urls) }",
};

describe("the history documents", () => {
  it("are Compass's, word for word", () => {
    expect(EVENT_FIELDS).toBe(FIELDS);
    expect(Object.keys(DOCUMENTS).sort()).toEqual(
      Object.keys(COMPASS_DOCUMENTS).sort(),
    );
    for (const [name, document] of Object.entries(DOCUMENTS))
      expect(norm(document)).toBe(COMPASS_DOCUMENTS[name]);
  });
});

describe("requests", () => {
  it("asks for the days of a range with events", () => {
    expect(activityDaysRequest("2026-11-09", "2026-12-08").variables).toEqual({
      start: "2026-11-09",
      end: "2026-12-08",
      filters: { includeTypes: ["event"] },
    });
  });

  it("asks for a day's events with a place, a page at a time", () => {
    const start = Date.UTC(2026, 11, 8);
    expect(dayEventsRequest(start, start + 86_400_000).variables).toEqual({
      input: {
        includeTypes: ["event"],
        hasLocation: true,
        startTime: "2026-12-08T00:00:00.000Z",
        endTime: "2026-12-09T00:00:00.000Z",
        sortBy: "time",
        sortOrder: "asc",
        first: 30,
      },
    });
    expect(
      dayEventsRequest(start, start + 1, "cursor-1", 500, true).variables.input,
    ).toMatchObject({
      sortOrder: "desc",
      first: 100,
      after: "cursor-1",
    });
    expect(
      dayEventsRequest(start, start + 1, null, 0).variables.input,
    ).toMatchObject({ first: 1 });
  });

  it("asks for the events near a point in a box around it, and the places there", () => {
    const { variables } = hereBeforeRequest(51.5, -0.12);
    const input = variables.input as { bbox: number[] };
    expect(variables).toMatchObject({
      lat: 51.5,
      lon: -0.12,
      radiusMeters: 200,
      placeLimit: 10,
    });
    expect(variables.input).toMatchObject({
      includeTypes: ["event"],
      hasLocation: true,
      sortOrder: "desc",
      first: 30,
    });
    const [minLon, minLat, maxLon, maxLat] = input.bbox;
    expect(minLon).toBeLessThan(-0.12);
    expect(maxLon).toBeGreaterThan(-0.12);
    expect(haversineDistanceM(51.5, -0.12, maxLat, -0.12)).toBeCloseTo(200, 3);
    expect(haversineDistanceM(51.5, -0.12, minLat, -0.12)).toBeCloseTo(200, 3);
    expect(hereBeforeRequest(0, 0, 200, 30, 1000).variables.placeLimit).toBe(
      200,
    );
  });

  it("asks for one point fewer than the trail page holds", () => {
    const start = Date.UTC(2026, 11, 8);
    expect(trailRequest(start, start + 3_600_000, 500).variables).toEqual({
      input: {
        startTime: "2026-12-08T00:00:00.000Z",
        endTime: "2026-12-08T01:00:00.000Z",
        maxPoints: 499,
        first: 500,
      },
    });
    expect(trailRequest(start, start + 1, 1).variables.input).toMatchObject({
      maxPoints: 1,
      first: 2,
    });
    expect(
      trailRequest(start, start + 1, 50_000).variables.input,
    ).toMatchObject({ maxPoints: 1999, first: 2000 });
  });

  it("searches place names only, with the words escaped", () => {
    expect(placeNamePattern("  Palace   of_Fine 100% \\Arts ")).toBe(
      "Palace of\\_Fine 100\\% \\\\Arts",
    );
    const { variables } = searchRequest("pala", {
      startMs: Date.UTC(2026, 0, 1),
      eventTypes: ["visited"],
    });
    expect(variables.input).toEqual({
      places: ["pala"],
      includeTypes: ["event"],
      hasLocation: true,
      startTime: "2026-01-01T00:00:00.000Z",
      eventTypes: ["visited"],
      sortBy: "time",
      sortOrder: "desc",
      first: 100,
    });
    expect(variables.input).not.toHaveProperty("query");
    expect(variables.input).not.toHaveProperty("bbox");
  });

  it("asks for one event, and fresh links for at most 100", () => {
    expect(eventRequest("event-7").variables).toEqual({ id: "event-7" });
    const links = Array.from(
      { length: 120 },
      (_, i) => `https://memory.example.com/files/${i}`,
    );
    expect((refreshMediaRequest(links).variables.urls as string[]).length).toBe(
      100,
    );
  });
});

describe("reading answers", () => {
  it("lists the days with events, newest first", () => {
    const answer = parseActivityDays({
      data: {
        activityTimeline: [
          { date: "2026-12-01", count: 3 },
          { date: "2026-12-07", count: 12 },
          { date: "2026-12-05", count: 0 },
          { date: "2026-02-30", count: 4 },
          { date: "yesterday", count: 4 },
        ],
      },
    });
    expect(answer).toEqual({
      value: [
        { date: "2026-12-07", count: 12 },
        { date: "2026-12-01", count: 3 },
      ],
      error: null,
      errorCode: null,
    });
  });

  it("keeps the errors of a partial answer, and fails one without data", () => {
    expect(
      parseActivityDays({
        data: { activityTimeline: [] },
        errors: [{ message: "slow", extensions: { code: "X" } }],
      }),
    ).toEqual({ value: [], error: "slow", errorCode: "X" });
    expect(
      parseActivityDays({
        data: null,
        errors: [
          {
            message: "Not authenticated",
            extensions: { code: "UNAUTHENTICATED" },
          },
          { message: "again" },
        ],
      }),
    ).toEqual({
      value: null,
      error: "Not authenticated; again",
      errorCode: "UNAUTHENTICATED",
    });
    expect(parseActivityDays("<html>")).toMatchObject({
      value: null,
      error: "Memory's answer was not JSON.",
    });
  });

  it("reads events: skips other kinds, knows an import time from a real one, and reads GeoJSON as [lon, lat]", () => {
    const answer = parseEvents(
      {
        data: {
          search: {
            totalCount: 3,
            pageInfo: { endCursor: "next", hasNextPage: true },
            edges: [
              { node: {} },
              {
                node: {
                  id: 7,
                  title: "Coffee",
                  startTime: "2026-12-07T09:30:00.000Z",
                  endTime: "2026-12-07T09:45:00",
                  eventType: "visited",
                  sourceSystem: "location",
                  locationName: "Corner Cafe",
                  locationCoordinates: {
                    type: "Point",
                    coordinates: [-0.12, 51.5],
                  },
                  timeSource: "device",
                  previewUrl: "https://memory.example.com/p/7",
                  mediaUrl: "",
                  mediaWidth: 640,
                  mediaHeight: 480,
                },
              },
              {
                node: {
                  id: "e-8",
                  startTime: "2026-12-08T10:00:00.000Z",
                  timeSource: "ingest",
                  locationCoordinates: {
                    type: "Point",
                    coordinates: [200, 51.5],
                  },
                },
              },
              { node: { startTime: "2026-12-08T10:00:00.000Z" } },
            ],
          },
        },
      },
      1234,
    );
    expect(answer.error).toBeNull();
    expect(answer.value).toMatchObject({
      endCursor: "next",
      hasNextPage: true,
      totalCount: 3,
    });
    expect(answer.value?.events).toEqual([
      {
        id: "7",
        title: "Coffee",
        startMs: Date.UTC(2026, 11, 7, 9, 30),
        endMs: Date.UTC(2026, 11, 7, 9, 45),
        timeUnknown: false,
        eventType: "visited",
        sourceSystem: "location",
        locationName: "Corner Cafe",
        latitude: 51.5,
        longitude: -0.12,
        previewUrl: "https://memory.example.com/p/7",
        mediaUrl: null,
        mediaContentType: null,
        mediaWidth: 640,
        mediaHeight: 480,
        linksIssuedAt: 1234,
      },
      expect.objectContaining({
        id: "e-8",
        startMs: null,
        endMs: null,
        timeUnknown: true,
        latitude: null,
      }),
    ]);
  });

  it("reads one event, and says when there is none", () => {
    expect(
      parseEvent({ data: { event: { id: "e-1", startTime: null } } }, 0).value,
    ).toMatchObject({ id: "e-1" });
    expect(parseEvent({ data: { event: null } }, 0)).toEqual({
      value: null,
      error: "Memory has no such event.",
      errorCode: null,
    });
  });

  it("reads the trail oldest first, without points off the globe or without a time", () => {
    const answer = parseTrail({
      data: {
        positionTrack: {
          points: [
            {
              latitude: 51.51,
              longitude: -0.12,
              startTime: "2026-12-08T10:00:00Z",
              endTime: "2026-12-08T10:05:00Z",
            },
            {
              latitude: 51.5,
              longitude: -0.12,
              startTime: "2026-12-08T09:00:00Z",
            },
            { latitude: 95, longitude: 0, startTime: "2026-12-08T09:30:00Z" },
            { latitude: 51.5, longitude: -0.1, startTime: null },
          ],
          totalCount: 4100,
          hasNextPage: true,
          bucketSeconds: 60,
        },
      },
    });
    expect(answer.value).toEqual({
      points: [
        {
          latitude: 51.5,
          longitude: -0.12,
          startMs: Date.UTC(2026, 11, 8, 9),
          endMs: Date.UTC(2026, 11, 8, 9),
        },
        {
          latitude: 51.51,
          longitude: -0.12,
          startMs: Date.UTC(2026, 11, 8, 10),
          endMs: Date.UTC(2026, 11, 8, 10, 5),
        },
      ],
      truncated: true,
      totalCount: 4100,
      bucketSeconds: 60,
    });
  });

  it("reads the places near a point, nearest first", () => {
    const answer = parseHereBefore(
      {
        data: {
          search: { edges: [] },
          places: [
            {
              distanceMeters: 120,
              place: {
                id: "p-2",
                name: "Park",
                latitude: 51.5,
                longitude: -0.12,
              },
            },
            {
              distanceMeters: 15,
              place: {
                id: 3,
                name: "",
                latitude: 51.5,
                longitude: -0.12,
                placeKind: "home",
              },
            },
            {
              distanceMeters: 5,
              place: { id: "p-4", latitude: "x", longitude: 0 },
            },
          ],
        },
      },
      0,
    );
    expect(answer.value?.places).toEqual([
      {
        id: "3",
        name: "Unnamed place",
        latitude: 51.5,
        longitude: -0.12,
        kind: "home",
        distanceM: 15,
      },
      {
        id: "p-2",
        name: "Park",
        latitude: 51.5,
        longitude: -0.12,
        kind: null,
        distanceM: 120,
      },
    ]);
    expect(answer.value?.events).toEqual({
      events: [],
      endCursor: null,
      hasNextPage: false,
      totalCount: 0,
    });
  });

  it("keeps only the events within a radius of a search by name", () => {
    const page = parseEvents(
      {
        data: {
          search: {
            totalCount: 2,
            pageInfo: { endCursor: "c", hasNextPage: true },
            edges: [
              {
                node: {
                  id: "near",
                  startTime: null,
                  locationCoordinates: { coordinates: [-0.12, 51.5] },
                },
              },
              {
                node: {
                  id: "far",
                  startTime: null,
                  locationCoordinates: { coordinates: [2.35, 48.85] },
                },
              },
            ],
          },
        },
      },
      0,
    );
    const kept = withinRadius(page, 51.5001, -0.12, 200, 30);
    expect(kept.value?.events.map((event) => event.id)).toEqual(["near"]);
    expect(kept.value).toMatchObject({
      endCursor: null,
      hasNextPage: false,
      totalCount: 1,
    });
  });

  it("reads fresh links in order, with null for a file that is gone", () => {
    expect(
      parseRefreshedLinks({
        data: { refreshMediaUrls: ["https://memory.example.com/a", null] },
      }).value,
    ).toEqual(["https://memory.example.com/a", null]);
  });

  it("recognises a refused token in a 200 answer", () => {
    const refused = {
      data: null,
      errors: [
        { message: "Unauthorized", extensions: { code: "UNAUTHENTICATED" } },
      ],
    };
    expect(saysUnauthenticated(refused)).toBe(true);
    expect(saysUnauthenticated({ data: {} })).toBe(false);
    expect(readErrors({ errors: [{}] })).toEqual({
      message: "Memory reported an error",
      code: null,
    });
  });
});

describe("days and places", () => {
  it("counts local days", () => {
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
    expect(addDays("2026-12-08", -29)).toBe("2026-11-09");
    expect(localDay(new Date(2026, 11, 8, 23, 59))).toBe("2026-12-08");
    const { startMs, endMs } = dayWindow("2026-12-08");
    expect(startMs).toBe(new Date(2026, 11, 8).getTime());
    expect(endMs).toBe(new Date(2026, 11, 9).getTime());
    expect(() => dayWindow("2026-13-01")).toThrow();
  });

  it("reads times with or without a zone as UTC", () => {
    expect(parseIso("2026-12-08T10:00:00")).toBe(Date.UTC(2026, 11, 8, 10));
    expect(parseIso("2026-12-08T10:00:00+01:00")).toBe(
      Date.UTC(2026, 11, 8, 9),
    );
    expect(parseIso("soon")).toBeNull();
  });

  it("measures on the sphere", () => {
    expect(haversineDistanceM(0, 0, 1, 0)).toBeCloseTo(111_195, -1);
    expect(boundingBox(89.9999, 10, 1000)).toEqual([
      -180,
      expect.any(Number),
      180,
      90,
    ]);
  });
});
