/**
 * The person's history in Companion Memory over GraphQL: days with activity, a day's events with a
 * place (and their photos), events near a point with the places known there, events at a place
 * found by name, one event, the position trail over a window, and fresh signatures for media links.
 * The requests and the reading of the answers; memoryClient.ts sends them.
 *
 * Ported from Companion Compass (companion-unity: Packages/com.companionintelligence.geo/Runtime/
 * History/MemoryHistory.cs and MemoryEvent.cs). The documents are copied from there word for word,
 * operation names included: Memory's `history` scope, which a CI Portal sign-in gets, allows only
 * the fields and inputs they use, and Compass checks them against Memory's committed schema and its
 * limits (150 fields, 12 levels).
 * Do not add a field here that is not in MemoryHistory.cs: Memory refuses the whole document for
 * one field outside the scope. Compass's CompanionCompassEventTypes is left out: the `history`
 * scope does not allow it.
 */

/** The days the History list covers, back from today (MemoryHistory.HistoryDays). */
export const HISTORY_DAYS = 30;

/** A page of a day's events (Memory's default page); Memory allows 100. */
export const PAGE_SIZE = 30;
export const MAX_PAGE_SIZE = 100;

/** The most trail points drawn: the server merges points into time buckets to stay under it. */
export const MAX_TRAIL_POINTS = 2000;

/** "Here, before" looks this far around a point, and lists at most this many places. */
export const HERE_BEFORE_RADIUS_M = 200;
export const HERE_BEFORE_PLACES = 10;

/** The most links one `refreshMediaUrls` call takes (Memory's FileResolver). */
export const MAX_REFRESH_LINKS = 100;

/** The event's fields every document selects (EventType). */
export const EVENT_FIELDS =
  "id title startTime endTime eventType sourceSystem locationName locationCoordinates timeSource " +
  "previewUrl mediaUrl mediaContentType mediaWidth mediaHeight";

export const ACTIVITY_DAYS_QUERY = `
  query CompanionCompassActivityDays($start: String!, $end: String!, $filters: ActivityTimelineFiltersInput) {
    activityTimeline(start: $start, end: $end, filters: $filters) { date count }
  }
`;

export const EVENTS_QUERY = `
  query CompanionCompassEvents($input: SearchInput!) {
    search(input: $input) {
      totalCount
      pageInfo { endCursor hasNextPage }
      edges { node { ... on EventType { ${EVENT_FIELDS} } } }
    }
  }
`;

export const HERE_BEFORE_QUERY = `
  query CompanionCompassHereBefore($input: SearchInput!, $lat: Float!, $lon: Float!, $radiusMeters: Float!, $placeLimit: Int!) {
    search(input: $input) {
      totalCount
      pageInfo { endCursor hasNextPage }
      edges { node { ... on EventType { ${EVENT_FIELDS} } } }
    }
    places: placesNear(latitude: $lat, longitude: $lon, radiusMeters: $radiusMeters, limit: $placeLimit) {
      distanceMeters
      place { id name latitude longitude placeKind }
    }
  }
`;

export const SEARCH_QUERY = `
  query CompanionCompassSearch($input: SearchInput!) {
    search(input: $input) {
      totalCount
      pageInfo { endCursor hasNextPage }
      edges { node { ... on EventType { ${EVENT_FIELDS} } } }
    }
  }
`;

export const EVENT_QUERY = `
  query CompanionCompassEvent($id: ID!) {
    event(id: $id) { ${EVENT_FIELDS} }
  }
`;

export const TRAIL_QUERY = `
  query CompanionCompassTrail($input: PositionTrackInput) {
    positionTrack(input: $input) {
      points { latitude longitude startTime endTime }
      totalCount
      hasNextPage
      bucketSeconds
    }
  }
`;

export const REFRESH_MEDIA_QUERY = `
  query CompanionCompassRefreshMedia($urls: [String!]!) {
    refreshMediaUrls(urls: $urls)
  }
`;

/** Every document here, by operation name. */
export const DOCUMENTS: Readonly<Record<string, string>> = {
  CompanionCompassActivityDays: ACTIVITY_DAYS_QUERY,
  CompanionCompassEvents: EVENTS_QUERY,
  CompanionCompassHereBefore: HERE_BEFORE_QUERY,
  CompanionCompassSearch: SEARCH_QUERY,
  CompanionCompassEvent: EVENT_QUERY,
  CompanionCompassTrail: TRAIL_QUERY,
  CompanionCompassRefreshMedia: REFRESH_MEDIA_QUERY,
};

// ── Types ───────────────────────────────────────────────────────────────────────────────────────

export interface GraphqlRequest {
  query: string;
  variables: Record<string, unknown>;
}

/** A calendar day with activity, `yyyy-MM-dd` as Memory counts it (the profile's time zone), and how many records it holds. */
export interface ActivityDay {
  date: string;
  count: number;
}

/** One event (`search` or `event(id)`): what happened, when, where and from which source, with its photo or video when it has one. */
export interface MemoryEvent {
  id: string;
  title: string | null;
  /** When it started, epoch ms; null when Memory has no real date for it ({@link timeUnknown}). */
  startMs: number | null;
  endMs: number | null;
  /** The date is only the import's wall clock (`timeSource = 'ingest'`): show "date unknown". */
  timeUnknown: boolean;
  /** "visited", "photo", "note", …: how it happened. */
  eventType: string | null;
  /** The data source it came from (`sourceSystem`). */
  sourceSystem: string | null;
  locationName: string | null;
  latitude: number | null;
  longitude: number | null;
  /** The thumbnail link, signed for a few minutes from {@link linksIssuedAt}; re-signed with `refreshMediaUrls`. */
  previewUrl: string | null;
  /** The original's link, likewise. */
  mediaUrl: string | null;
  mediaContentType: string | null;
  mediaWidth: number;
  mediaHeight: number;
  /** When the answer holding the links was read, epoch ms. */
  linksIssuedAt: number;
}

/** A page of events from `search`, with the cursor for the next one. */
export interface EventPage {
  events: MemoryEvent[];
  endCursor: string | null;
  hasNextPage: boolean;
  /** How many match in all (Memory's count, which may be an estimate for large sets). */
  totalCount: number;
}

/** A place the person knows near a point (`placesNear`). */
export interface NearPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  kind: string | null;
  distanceM: number;
}

/** Events near a point, newest first, and the places the person knows there ("Here, before"). */
export interface HereBefore {
  events: EventPage;
  places: NearPlace[];
}

/** One point of the position trail: where the person was over a span of time. */
export interface TrailPoint {
  latitude: number;
  longitude: number;
  startMs: number;
  endMs: number;
}

/** The trail over a time window (`positionTrack`), oldest first. */
export interface Trail {
  points: TrailPoint[];
  /** More points were left on the server than one page holds: say so rather than pass it off as whole. */
  truncated: boolean;
  totalCount: number;
  /** How many seconds the server merged into each point to stay under the limit (0: none). */
  bucketSeconds: number;
}

/** What a Memory query answered: a value, a partial one with an error beside it, or why there is none. */
export interface MemoryAnswer<T> {
  value: T | null;
  error: string | null;
  /** Memory's machine-readable code (UNAUTHENTICATED, FORBIDDEN, BAD_REQUEST), when it gave one. */
  errorCode: string | null;
}

// ── Small readers (JsonNode's rules: a numeric string is not a number, an id may be either) ───────

type Json = Record<string, unknown>;

function obj(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {};
}

function items(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function num(value: unknown, fallback = Number.NaN): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function int(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.trunc(value)
    : fallback;
}

function bool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function idString(value: unknown): string | null {
  if (typeof value === "string") return value || null;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function isLatLon(lat: number, lon: number): boolean {
  return (
    !Number.isNaN(lat) &&
    !Number.isNaN(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/** An ISO 8601 time as epoch ms; one with no zone is UTC, as Memory writes them. Null when it is not one. */
export function parseIso(text: unknown): number | null {
  if (typeof text !== "string" || !text) return null;
  const zoned = /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text) ? `${text}Z` : text;
  const ms = Date.parse(zoned);
  return Number.isNaN(ms) ? null : ms;
}

/** An ISO 8601 UTC time with milliseconds, as Memory takes them. */
export function isoUtc(ms: number): string {
  return new Date(ms).toISOString();
}

// ── Days ────────────────────────────────────────────────────────────────────────────────────────

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

/** `yyyy-MM-dd` of a date in this device's time zone, as the History list names days. */
export function localDay(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The parts of a `yyyy-MM-dd` day, or null when it is not a real one. */
export function parseDay(
  text: unknown,
): { year: number; month: number; day: number } | null {
  if (typeof text !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [year, month, day] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
    ? { year, month, day }
    : null;
}

/** A day `offset` days from `day` (negative for earlier), `yyyy-MM-dd`. */
export function addDays(day: string, offset: number): string {
  const parts = parseDay(day);
  if (!parts) throw new Error(`Not a day: ${day}`);
  return localDay(new Date(parts.year, parts.month - 1, parts.day + offset));
}

/** A day's window as Compass reads it: from local midnight to the next, as epoch ms. */
export function dayWindow(day: string): { startMs: number; endMs: number } {
  const parts = parseDay(day);
  if (!parts) throw new Error(`Not a day: ${day}`);
  return {
    startMs: new Date(parts.year, parts.month - 1, parts.day).getTime(),
    endMs: new Date(parts.year, parts.month - 1, parts.day + 1).getTime(),
  };
}

// ── Geometry (Geodesy.cs, on a sphere of the WGS-84 mean radius) ───────────────────────────────────

const SPHERE_RADIUS_M = 6_371_000;
const DEG = Math.PI / 180;

/** The great-circle distance between two points, metres. */
export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dPhi = (lat2 - lat1) * DEG;
  const dLambda = (lon2 - lon1) * DEG;
  const a =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLambda / 2) ** 2;
  return SPHERE_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** `[minLon, minLat, maxLon, maxLat]` around a circle, as `search` takes a box; never leaves out a point of the circle. */
export function boundingBox(
  lat: number,
  lon: number,
  radiusM: number,
): [number, number, number, number] {
  const angular = radiusM / SPHERE_RADIUS_M;
  const latDelta = angular / DEG;
  const minLat = Math.max(-90, lat - latDelta);
  const maxLat = Math.min(90, lat + latDelta);
  if (lat - latDelta <= -90 || lat + latDelta >= 90)
    return [-180, minLat, 180, maxLat];
  const lonDelta =
    Math.asin(Math.min(1, Math.sin(angular) / Math.cos(lat * DEG))) / DEG;
  return [lon - lonDelta, minLat, lon + lonDelta, maxLat];
}

// ── Requests ────────────────────────────────────────────────────────────────────────────────────

function clampPage(first: number): number {
  return Math.max(1, Math.min(MAX_PAGE_SIZE, Math.trunc(first)));
}

/**
 * Days with events from `firstDay` to `lastDay`, inclusive (`yyyy-MM-dd`). The timeline counts
 * events of every kind (it has no location filter), so a day may have none with a place.
 */
export function activityDaysRequest(
  firstDay: string,
  lastDay: string,
): GraphqlRequest {
  return {
    query: ACTIVITY_DAYS_QUERY,
    variables: {
      start: firstDay,
      end: lastDay,
      filters: { includeTypes: ["event"] },
    },
  };
}

/**
 * Events with a place between two instants, in time order, a page at a time (`after` is the last
 * page's end cursor, or null for the first). `newestFirst` turns the order round.
 */
export function dayEventsRequest(
  startMs: number,
  endMs: number,
  after: string | null = null,
  first: number = PAGE_SIZE,
  newestFirst = false,
): GraphqlRequest {
  const input: Record<string, unknown> = {
    includeTypes: ["event"],
    hasLocation: true,
    startTime: isoUtc(startMs),
    endTime: isoUtc(endMs),
    sortBy: "time",
    sortOrder: newestFirst ? "desc" : "asc",
    first: clampPage(first),
  };
  if (after) input.after = after;
  return { query: EVENTS_QUERY, variables: { input } };
}

/** Events within `radiusM` of a point, newest first, and the places the person knows there. */
export function hereBeforeRequest(
  lat: number,
  lon: number,
  radiusM: number = HERE_BEFORE_RADIUS_M,
  first: number = PAGE_SIZE,
  placeLimit: number = HERE_BEFORE_PLACES,
): GraphqlRequest {
  return {
    query: HERE_BEFORE_QUERY,
    variables: {
      input: {
        includeTypes: ["event"],
        hasLocation: true,
        bbox: boundingBox(lat, lon, radiusM),
        sortBy: "time",
        sortOrder: "desc",
        first: clampPage(first),
      },
      lat,
      lon,
      radiusMeters: radiusM,
      placeLimit: Math.max(1, Math.min(200, Math.trunc(placeLimit))),
    },
  };
}

/**
 * The words as `places` matches them. Memory looks for the pattern anywhere in a place's name,
 * ignoring case (`ILIKE '%…%'`), where `%` or `_` match any text: those and the backslash are
 * escaped so that they stand for themselves. Runs of spaces become one, as names are written.
 */
export function placeNamePattern(words: string | null | undefined): string {
  const text = (words ?? "").split(/\s+/).filter(Boolean).join(" ");
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export interface SearchOptions {
  startMs?: number;
  endMs?: number;
  eventTypes?: readonly string[];
  /** Default a whole page ({@link MAX_PAGE_SIZE}), since {@link withinRadius} may keep fewer. */
  first?: number;
}

/**
 * Events at a place whose name holds `words` ("pala" finds the Palace of Fine Arts), newest first,
 * within a time range and kinds when given. The words go to Memory as `places`, which matches place
 * names only, never as `query`, which also reads descriptions and photos and which the `history`
 * scope refuses. No box goes with them either: Memory takes an event by its place's name OR inside a
 * box, so a box would bring every event in it. Keep the events near enough with {@link withinRadius}.
 */
export function searchRequest(
  words: string,
  options: SearchOptions = {},
): GraphqlRequest {
  const input: Record<string, unknown> = {
    places: [placeNamePattern(words)],
    includeTypes: ["event"],
    hasLocation: true,
  };
  if (options.startMs !== undefined) input.startTime = isoUtc(options.startMs);
  if (options.endMs !== undefined) input.endTime = isoUtc(options.endMs);
  if (options.eventTypes) input.eventTypes = [...options.eventTypes];
  input.sortBy = "time";
  input.sortOrder = "desc";
  input.first = clampPage(options.first ?? MAX_PAGE_SIZE);
  return { query: SEARCH_QUERY, variables: { input } };
}

/**
 * The events of a search's answer within `radiusM` of a point, at most `first`, in Memory's order.
 * The page it makes is the last one: Memory's cursor would skip what this drops, and its count was
 * of the matches anywhere. An answer with no page comes back as it is.
 */
export function withinRadius(
  answer: MemoryAnswer<EventPage>,
  lat: number,
  lon: number,
  radiusM: number,
  first: number,
): MemoryAnswer<EventPage> {
  if (!answer.value) return answer;
  const most = clampPage(first);
  const kept: MemoryEvent[] = [];
  for (const event of answer.value.events) {
    if (kept.length === most) break;
    if (
      event.latitude !== null &&
      event.longitude !== null &&
      haversineDistanceM(lat, lon, event.latitude, event.longitude) <= radiusM
    )
      kept.push(event);
  }
  return {
    value: {
      events: kept,
      endCursor: null,
      hasNextPage: false,
      totalCount: kept.length,
    },
    error: answer.error,
    errorCode: answer.errorCode,
  };
}

/** One event by its id. */
export function eventRequest(id: string): GraphqlRequest {
  return { query: EVENT_QUERY, variables: { id: id ?? "" } };
}

/** Fresh signatures for up to {@link MAX_REFRESH_LINKS} links, in order. */
export function refreshMediaRequest(
  links: readonly (string | null | undefined)[],
): GraphqlRequest {
  return {
    query: REFRESH_MEDIA_QUERY,
    variables: {
      urls: links.slice(0, MAX_REFRESH_LINKS).map((link) => link ?? ""),
    },
  };
}

/**
 * The trail between two instants, at most `maxPoints` points (capped at {@link MAX_TRAIL_POINTS}),
 * on one page. The server's buckets are lined up with its own clock rather than the window, so a
 * window can touch one bucket more than `maxPoints`: it is asked for one fewer than the page holds,
 * or the newest point, where the person is now, can fall off the page (MemoryHistory.BuildTrailRequest).
 */
export function trailRequest(
  startMs: number,
  endMs: number,
  maxPoints: number = MAX_TRAIL_POINTS,
): GraphqlRequest {
  const points = Math.max(2, Math.min(MAX_TRAIL_POINTS, Math.trunc(maxPoints)));
  return {
    query: TRAIL_QUERY,
    variables: {
      input: {
        startTime: isoUtc(startMs),
        endTime: isoUtc(endMs),
        maxPoints: points - 1,
        first: points,
      },
    },
  };
}

// ── Answers ─────────────────────────────────────────────────────────────────────────────────────

/** The GraphQL errors of an answer, joined, and the first machine-readable code; null when there are none. */
export function readErrors(
  body: unknown,
): { message: string; code: string | null } | null {
  const errors = items(obj(body).errors);
  if (errors.length === 0) return null;
  const messages: string[] = [];
  let code: string | null = null;
  for (const error of errors) {
    const message = nonEmpty(obj(error).message);
    if (message) messages.push(message);
    code ??= nonEmpty(obj(obj(error).extensions).code);
  }
  return {
    message:
      messages.length > 0 ? messages.join("; ") : "Memory reported an error",
    code,
  };
}

/**
 * Whether an answer says the credentials were refused: an error coded UNAUTHENTICATED. Memory
 * answers a refused token so with HTTP 200, not 401, so the body is read as well as the status.
 */
export function saysUnauthenticated(body: unknown): boolean {
  return items(obj(body).errors).some(
    (error) => obj(obj(error).extensions).code === "UNAUTHENTICATED",
  );
}

/** The root of a GraphQL answer, or the failure when it has no data (not JSON, or errors with `data` null or missing). */
function root<T>(
  body: unknown,
): { data: Json; failed: null } | { data: null; failed: MemoryAnswer<T> } {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return {
      data: null,
      failed: {
        value: null,
        error: "Memory's answer was not JSON.",
        errorCode: null,
      },
    };
  const errors = readErrors(body);
  const data = (body as Json).data;
  if (errors && (data === null || data === undefined))
    return {
      data: null,
      failed: { value: null, error: errors.message, errorCode: errors.code },
    };
  return { data: obj(data), failed: null };
}

/** The value, with the errors of a partial answer (data and errors both) kept beside it. */
function partial<T>(body: unknown, value: T): MemoryAnswer<T> {
  const errors = readErrors(body);
  return {
    value,
    error: errors?.message ?? null,
    errorCode: errors?.code ?? null,
  };
}

/** The latitude and longitude of a GeoJSON Point (`{"type":"Point","coordinates":[lon, lat]}`), as Memory stores `locationCoordinates`. */
export function readPoint(
  geometry: unknown,
): { latitude: number; longitude: number } | null {
  if (!geometry || typeof geometry !== "object") return null;
  const shape = geometry as Json;
  if (typeof shape.type === "string" && shape.type.toLowerCase() !== "point")
    return null;
  const coordinates = items(shape.coordinates);
  if (coordinates.length < 2) return null;
  const lon = num(coordinates[0]);
  const lat = num(coordinates[1]);
  return isLatLon(lat, lon) ? { latitude: lat, longitude: lon } : null;
}

/** An EventType node; null when it is not one (search returns many kinds) or has no id. */
function readEvent(node: unknown, issuedAt: number): MemoryEvent | null {
  const event = obj(node);
  const id = idString(event.id);
  // Only an event selects startTime here: other kinds in a search answer come back as empty objects.
  if (!id || !("startTime" in event)) return null;
  const unknown = event.timeSource === "ingest";
  const point = readPoint(event.locationCoordinates);
  return {
    id,
    title: nonEmpty(event.title),
    startMs: unknown ? null : parseIso(event.startTime),
    endMs: unknown ? null : parseIso(event.endTime),
    timeUnknown: unknown,
    eventType: nonEmpty(event.eventType),
    sourceSystem: nonEmpty(event.sourceSystem),
    locationName: nonEmpty(event.locationName),
    latitude: point?.latitude ?? null,
    longitude: point?.longitude ?? null,
    previewUrl: nonEmpty(event.previewUrl),
    mediaUrl: nonEmpty(event.mediaUrl),
    mediaContentType: nonEmpty(event.mediaContentType),
    mediaWidth: int(event.mediaWidth),
    mediaHeight: int(event.mediaHeight),
    linksIssuedAt: issuedAt,
  };
}

function readPage(search: unknown, issuedAt: number): EventPage {
  const page = obj(search);
  const events: MemoryEvent[] = [];
  for (const edge of items(page.edges)) {
    const event = readEvent(obj(edge).node, issuedAt);
    if (event) events.push(event);
  }
  const pageInfo = obj(page.pageInfo);
  return {
    events,
    endCursor: nonEmpty(pageInfo.endCursor),
    hasNextPage: bool(pageInfo.hasNextPage),
    totalCount: int(page.totalCount, events.length),
  };
}

/** Days with events, newest first; days with none are left out. */
export function parseActivityDays(body: unknown): MemoryAnswer<ActivityDay[]> {
  const { data, failed } = root<ActivityDay[]>(body);
  if (failed) return failed;
  const days: ActivityDay[] = [];
  for (const bucket of items(data.activityTimeline)) {
    const date = obj(bucket).date;
    if (!parseDay(date)) continue;
    const count = int(obj(bucket).count);
    if (count > 0) days.push({ date: date as string, count });
  }
  days.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return partial(body, days);
}

/** A page of events from a `search` answer (non-events in it are skipped). */
export function parseEvents(
  body: unknown,
  issuedAt: number,
): MemoryAnswer<EventPage> {
  const { data, failed } = root<EventPage>(body);
  if (failed) return failed;
  return partial(body, readPage(data.search, issuedAt));
}

/** Events near a point and the places known there, nearest first. */
export function parseHereBefore(
  body: unknown,
  issuedAt: number,
): MemoryAnswer<HereBefore> {
  const { data, failed } = root<HereBefore>(body);
  if (failed) return failed;
  const places: NearPlace[] = [];
  for (const item of items(data.places)) {
    const place = obj(obj(item).place);
    const id = idString(place.id);
    const latitude = num(place.latitude);
    const longitude = num(place.longitude);
    if (!id || !isLatLon(latitude, longitude)) continue;
    places.push({
      id,
      name: nonEmpty(place.name) ?? "Unnamed place",
      latitude,
      longitude,
      kind: nonEmpty(place.placeKind),
      distanceM: num(obj(item).distanceMeters),
    });
  }
  places.sort((a, b) => a.distanceM - b.distanceM);
  return partial(body, { events: readPage(data.search, issuedAt), places });
}

/** One event, or an error: a missing event (another person's, or deleted) is an error too. */
export function parseEvent(
  body: unknown,
  issuedAt: number,
): MemoryAnswer<MemoryEvent> {
  const { data, failed } = root<MemoryEvent>(body);
  if (failed) return failed;
  const event = readEvent(data.event, issuedAt);
  if (!event)
    return { value: null, error: "Memory has no such event.", errorCode: null };
  return partial(body, event);
}

/** The fresh links, in the order asked; null where Memory no longer has the file for this person. */
export function parseRefreshedLinks(
  body: unknown,
): MemoryAnswer<(string | null)[]> {
  const { data, failed } = root<(string | null)[]>(body);
  if (failed) return failed;
  return partial(
    body,
    items(data.refreshMediaUrls).map((link) => nonEmpty(link)),
  );
}

/** The trail, oldest first; points off the globe or without a time are dropped. */
export function parseTrail(body: unknown): MemoryAnswer<Trail> {
  const { data, failed } = root<Trail>(body);
  if (failed) return failed;
  const track = obj(data.positionTrack);
  const points: TrailPoint[] = [];
  for (const item of items(track.points)) {
    const point = obj(item);
    const latitude = num(point.latitude);
    const longitude = num(point.longitude);
    const startMs = parseIso(point.startTime);
    if (!isLatLon(latitude, longitude) || startMs === null) continue;
    points.push({
      latitude,
      longitude,
      startMs,
      endMs: parseIso(point.endTime) ?? startMs,
    });
  }
  points.sort((a, b) => a.startMs - b.startMs);
  return partial(body, {
    points,
    truncated: bool(track.hasNextPage),
    totalCount: int(track.totalCount, points.length),
    bucketSeconds: int(track.bucketSeconds),
  });
}
