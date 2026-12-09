import type { HttpTransport } from "../account/httpTransport";
import {
  portalAccountSession,
  type BearerTokenSource,
  type PortalAccountStatus,
} from "../account/portalAccountSession";
import { PortalMemoryClient, type MemoryReading } from "./memoryClient";
import {
  addDays,
  dayWindow,
  haversineDistanceM,
  HISTORY_DAYS,
  localDay,
  MAX_PAGE_SIZE,
  type ActivityDay,
  type MemoryEvent,
  type Trail,
} from "./memoryHistory";
import {
  findPortalMemory,
  type FindPortalMemoryOptions,
  type MemoryLookupResult,
  type MemoryReach,
} from "./memoryLookup";

/** What the History view needs of the sign-in. PortalAccountSession has it all. */
export interface MemorySignIn extends BearerTokenSource {
  getSnapshot(): { status: PortalAccountStatus };
  subscribe(listener: () => void): () => void;
  memoryAudience(): string | null;
  httpTransport(): HttpTransport;
}

/**
 * Where the History view stands:
 * - `signedOut`: no CI Portal sign-in;
 * - `needsNativeApp`: this build cannot find the person's Memory (the website, the desktop app,
 *   visionOS: see account/httpTransport.ts);
 * - `idle`: signed in, nothing read yet;
 * - `finding`, `loading`: asking the Portal where the Memory is, then reading its days;
 * - `notFound`: the sign-in names no Memory, or the Portal lists none to read;
 * - `ready`: {@link MemoryHistorySnapshot.days} holds the recent days;
 * - `tooOld`: the Memory refused the sign-in (a release before 2026.12.5);
 * - `unreachable`: the Memory did not answer (Private VPN, This machine only, offline);
 * - `error`: anything else, said in {@link MemoryHistorySnapshot.message}.
 */
export type MemoryHistoryStatus =
  | "signedOut"
  | "needsNativeApp"
  | "idle"
  | "finding"
  | "notFound"
  | "loading"
  | "ready"
  | "tooOld"
  | "unreachable"
  | "error";

/** The Memory being read, for the page. */
export interface MemoryLabel {
  name: string | null;
  host: string;
  reach: MemoryReach | null;
  selfHosted: boolean;
}

/** A place the person was on a day, from the events with a place: first seen, and how many events there. */
export interface DayPlace {
  name: string;
  firstMs: number | null;
  visits: number;
}

/** The day's position trail in short: how far, and from when to when. */
export interface TrailSummary {
  points: number;
  /** Along the trail's points, so an underestimate where the server merged points into buckets. */
  distanceM: number;
  startMs: number;
  endMs: number;
  /** The server held more points than were asked for. */
  truncated: boolean;
}

export interface DaySummary {
  date: string;
  places: DayPlace[];
  /** How many events with a place were read for the day (one page). */
  events: number;
  /** The day has more events with a place than were read. */
  moreEvents: boolean;
  /** Null when the day has no trail, or it could not be read. */
  trail: TrailSummary | null;
  /** What part of the day could not be read, in words for the page. */
  error: string | null;
}

export interface MemoryHistorySnapshot {
  status: MemoryHistoryStatus;
  /** Words for the page about where things stand; null when there is nothing to say. */
  message: string | null;
  /** The Memory read, once found. */
  memory: MemoryLabel | null;
  /** Days with activity in the last {@link HISTORY_DAYS}, newest first. */
  days: ActivityDay[];
  /** The day opened from the list, if any, and what was read of it. */
  openDay: string | null;
  dayLoading: boolean;
  day: DaySummary | null;
}

export const HISTORY_SIGNED_OUT =
  "Sign in to your Companion account to see your history.";
export const HISTORY_NEEDS_NATIVE_APP =
  "For now only the Android and iOS apps can read your history: this version of the app can't yet ask the CI Portal where your Memory is.";
export const HISTORY_FINDING = "Looking up your Memory…";
export const HISTORY_LOADING = "Reading your history…";
export const HISTORY_RENEWAL_PENDING =
  "Your sign-in ran out and could not be renewed yet. Try again in a moment, or sign in again.";

/** Trail points asked for a day: enough for its length and times, far fewer than the server's limit. */
export const DAY_TRAIL_POINTS = 500;

const RESTING: MemoryHistorySnapshot = {
  status: "idle",
  message: null,
  memory: null,
  days: [],
  openDay: null,
  dayLoading: false,
  day: null,
};

type FindMemory = (
  options: FindPortalMemoryOptions,
) => Promise<MemoryLookupResult>;

export interface PortalMemoryHistoryOptions {
  signIn?: MemorySignIn;
  /** This device's clock, epoch ms. */
  now?: () => number;
  /** Asks the Portal for the Memory. Default: {@link findPortalMemory}. */
  findMemory?: FindMemory;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function placeName(event: MemoryEvent): string {
  if (event.locationName) return event.locationName.trim();
  if (event.latitude !== null && event.longitude !== null)
    return `Near ${event.latitude.toFixed(3)}, ${event.longitude.toFixed(3)}`;
  return "Unnamed place";
}

/** The day's places in the order first seen, with how many events each had. */
export function summarizePlaces(events: readonly MemoryEvent[]): DayPlace[] {
  const places = new Map<string, DayPlace>();
  for (const event of events) {
    const name = placeName(event);
    const place = places.get(name);
    if (place) {
      place.visits += 1;
      if (place.firstMs === null) place.firstMs = event.startMs;
    } else {
      places.set(name, { name, firstMs: event.startMs, visits: 1 });
    }
  }
  return [...places.values()];
}

/** How far the trail goes and when; null when it has no point. */
export function summarizeTrail(trail: Trail): TrailSummary | null {
  const points = trail.points;
  if (points.length === 0) return null;
  let distanceM = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    distanceM += haversineDistanceM(
      a.latitude,
      a.longitude,
      b.latitude,
      b.longitude,
    );
  }
  return {
    points: points.length,
    distanceM,
    startMs: points[0].startMs,
    endMs: points[points.length - 1].endMs,
    truncated: trail.truncated,
  };
}

/**
 * The History view's state: the person's Memory found through the CI Portal with their sign-in
 * (lazily, once per sign-in and Memory, as Compass's CompassPortal does), the days with activity in
 * the last {@link HISTORY_DAYS}, and the places and trail of the day opened. Nothing is read until
 * {@link load} is called, and nothing is stored: signing out or in again forgets it all.
 */
export class PortalMemoryHistory {
  private snapshot: MemoryHistorySnapshot;
  private client: PortalMemoryClient | null = null;
  /** Bumped whenever what is under way stops mattering (sign-out, a new sign-in, a new load). */
  private generation = 0;
  private dayRequest = 0;
  private signedIn: boolean;
  private audience: string | null;
  private readonly signIn: MemorySignIn;
  private readonly now: () => number;
  private readonly findMemory: FindMemory;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: () => void;

  constructor(options: PortalMemoryHistoryOptions = {}) {
    this.signIn = options.signIn ?? portalAccountSession;
    this.now = options.now ?? Date.now;
    this.findMemory = options.findMemory ?? findPortalMemory;
    this.signedIn = this.signIn.getSnapshot().status === "signedIn";
    this.audience = this.signedIn ? this.signIn.memoryAudience() : null;
    this.snapshot = this.restingState();
    this.unsubscribe = this.signIn.subscribe(this.onSignInChange);
  }

  getSnapshot = (): MemoryHistorySnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Stops following the sign-in (tests; the app's one view lives as long as the page). */
  dispose(): void {
    this.unsubscribe();
    this.forget();
  }

  /** Finds the Memory when it has not been found for this sign-in yet, then reads its recent days. Also "Try again". */
  async load(): Promise<void> {
    const resting = this.restingState();
    if (resting.status !== "idle") {
      this.publish(resting);
      return;
    }
    const generation = ++this.generation;
    this.dayRequest += 1;
    const transport = this.signIn.httpTransport();
    let client = this.client;
    if (!client) {
      this.publish({ ...RESTING, status: "finding", message: HISTORY_FINDING });
      const found = await this.findMemory({
        transport,
        bearer: this.signIn,
        audience: this.audience,
      });
      if (generation !== this.generation) return;
      if (!found.ok) {
        this.publish(this.lookupState(found));
        return;
      }
      client = new PortalMemoryClient(
        found.memory,
        this.signIn,
        transport,
        this.now,
      );
      this.client = client;
    }
    const memory = this.label(client);
    this.publish({
      ...RESTING,
      status: "loading",
      message: HISTORY_LOADING,
      memory,
    });
    const today = localDay(new Date(this.now()));
    const reading = await client.activityDays(
      addDays(today, -(HISTORY_DAYS - 1)),
      today,
    );
    if (generation !== this.generation) return;
    if (reading.value === null) {
      this.publish(this.problemState(reading, memory));
      return;
    }
    this.publish({
      ...RESTING,
      status: "ready",
      message: reading.error,
      memory,
      days: reading.value,
    });
  }

  /** Reads a listed day's places and trail. */
  async openDay(date: string): Promise<void> {
    const client = this.client;
    if (!client || this.snapshot.status !== "ready") return;
    const generation = this.generation;
    const request = ++this.dayRequest;
    this.publish({
      ...this.snapshot,
      openDay: date,
      dayLoading: true,
      day: null,
    });
    const { startMs, endMs } = dayWindow(date);
    const [events, trail] = await Promise.all([
      client.dayEvents(startMs, endMs, null, MAX_PAGE_SIZE),
      client.trail(startMs, endMs, DAY_TRAIL_POINTS),
    ]);
    if (generation !== this.generation || request !== this.dayRequest) return;
    // The sign-in or the Memory itself failed: that is the whole view's state, not the day's.
    const whole = [events, trail].find(
      (reading) =>
        reading.problem === "refused" || reading.problem === "signedOut",
    );
    if (whole) {
      this.publish(this.problemState(whole, this.snapshot.memory));
      return;
    }
    if (
      events.value === null &&
      trail.value === null &&
      events.problem === "unreachable"
    ) {
      this.publish(this.problemState(events, this.snapshot.memory));
      return;
    }
    const page = events.value;
    const errors = [
      ...new Set(
        [events.error, trail.error].filter((error): error is string =>
          Boolean(error),
        ),
      ),
    ];
    this.publish({
      ...this.snapshot,
      dayLoading: false,
      day: {
        date,
        places: page ? summarizePlaces(page.events) : [],
        events: page?.events.length ?? 0,
        moreEvents: page?.hasNextPage ?? false,
        trail: trail.value ? summarizeTrail(trail.value) : null,
        error: errors.length > 0 ? errors.join(" ") : null,
      },
    });
  }

  /** Back to the list of days. */
  closeDay(): void {
    this.dayRequest += 1;
    if (this.snapshot.openDay === null) return;
    this.publish({
      ...this.snapshot,
      openDay: null,
      dayLoading: false,
      day: null,
    });
  }

  // ── State ───────────────────────────────────────────────────────────────────────────────────

  /** Signed out, in a build that cannot read, or ready to read. */
  private restingState(): MemoryHistorySnapshot {
    if (this.signIn.getSnapshot().status !== "signedIn")
      return { ...RESTING, status: "signedOut", message: HISTORY_SIGNED_OUT };
    if (this.signIn.httpTransport().kind !== "native")
      return {
        ...RESTING,
        status: "needsNativeApp",
        message: HISTORY_NEEDS_NATIVE_APP,
      };
    return RESTING;
  }

  private lookupState(
    found: Extract<MemoryLookupResult, { ok: false }>,
  ): MemoryHistorySnapshot {
    switch (found.reason) {
      case "noMemoryPicked":
      case "notListed":
      case "noAddress":
        return { ...RESTING, status: "notFound", message: found.error };
      case "needsNativeApp":
        return {
          ...RESTING,
          status: "needsNativeApp",
          message: HISTORY_NEEDS_NATIVE_APP,
        };
      case "signedOut":
        return this.signedOutState();
      default:
        return { ...RESTING, status: "error", message: found.error };
    }
  }

  private problemState(
    reading: MemoryReading<unknown>,
    memory: MemoryLabel | null,
  ): MemoryHistorySnapshot {
    switch (reading.problem) {
      case "refused":
        return { ...RESTING, status: "tooOld", message: reading.error, memory };
      case "unreachable":
        return {
          ...RESTING,
          status: "unreachable",
          message: reading.error,
          memory,
        };
      case "signedOut":
        return this.signedOutState();
      default:
        return {
          ...RESTING,
          status: "error",
          message: reading.error ?? "Could not read your history.",
          memory,
        };
    }
  }

  /** No token came: signed out, or signed in with an access token that ran out and could not be renewed yet. */
  private signedOutState(): MemoryHistorySnapshot {
    return this.signIn.getSnapshot().status === "signedIn"
      ? { ...RESTING, status: "error", message: HISTORY_RENEWAL_PENDING }
      : { ...RESTING, status: "signedOut", message: HISTORY_SIGNED_OUT };
  }

  private label(client: PortalMemoryClient): MemoryLabel {
    const memory = client.memory;
    return {
      name: memory.name,
      host: hostOf(memory.url),
      reach: memory.reach,
      selfHosted: memory.selfHosted,
    };
  }

  /** Signed out, or in again for this or another Memory: what was found and read is for nobody now. A renewal changes nothing. */
  private onSignInChange = (): void => {
    const signedIn = this.signIn.getSnapshot().status === "signedIn";
    const audience = signedIn ? this.signIn.memoryAudience() : null;
    if (signedIn === this.signedIn && audience === this.audience) return;
    this.signedIn = signedIn;
    this.audience = audience;
    this.forget();
    this.publish(this.restingState());
  };

  private forget(): void {
    this.generation += 1;
    this.dayRequest += 1;
    this.client = null;
  }

  private publish(snapshot: MemoryHistorySnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}

/** The app's History view. */
export const portalMemoryHistory = new PortalMemoryHistory();
