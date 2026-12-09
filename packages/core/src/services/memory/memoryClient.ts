import type { HttpReply, HttpTransport } from "../account/httpTransport";
import type { BearerTokenSource } from "../account/portalAccountSession";
import {
  activityDaysRequest,
  dayEventsRequest,
  eventRequest,
  HERE_BEFORE_RADIUS_M,
  hereBeforeRequest,
  MAX_TRAIL_POINTS,
  PAGE_SIZE,
  parseActivityDays,
  parseEvent,
  parseEvents,
  parseHereBefore,
  parseRefreshedLinks,
  parseTrail,
  readErrors,
  refreshMediaRequest,
  saysUnauthenticated,
  searchRequest,
  trailRequest,
  type ActivityDay,
  type EventPage,
  type GraphqlRequest,
  type HereBefore,
  type MemoryAnswer,
  type MemoryEvent,
  type SearchOptions,
  type Trail,
} from "./memoryHistory";
import type { PortalMemory } from "./memoryLookup";

/** Where GraphQL answers behind Memory's gateway, the address the CI Portal lists: `/api/graphql` goes to the API. */
export const GATEWAY_GRAPHQL_PATH = "/api/graphql";

/** The first Companion Memory release that lets this app read history with a CI Portal sign-in. */
export const MEMORY_MIN_VERSION = "2026.12.5";

const MEMORY_TIMEOUT_MS = 20_000;

/**
 * Why a reading failed, for the page:
 * - `signedOut`: no token to send (signed out, or the sign-in ran out and could not be renewed);
 *   nothing was sent.
 * - `refused`: Memory would not take this app's sign-in even after a renewal (401 or
 *   UNAUTHENTICATED), or refused a history question (403 or FORBIDDEN). Memory releases before
 *   {@link MEMORY_MIN_VERSION} refuse every token issued to this app.
 * - `unreachable`: no answer: offline, a Private VPN this device is not on, a name that does not
 *   resolve, a time-out. A Memory the Portal marks "This machine only" is not even tried.
 * - `failed`: any other failure: an HTTP error, an answer that is not GraphQL, an error in it.
 */
export type MemoryProblem = "signedOut" | "refused" | "unreachable" | "failed";

export interface MemoryReading<T> {
  /** What came: a whole answer, or a partial one with {@link error} beside it; null when nothing usable came. */
  value: T | null;
  /** Why it failed, or what part of it failed, in words for the page; null when whole. */
  error: string | null;
  /** What kind of failure, when there is no value; null otherwise. */
  problem: MemoryProblem | null;
}

export const MEMORY_TOO_OLD =
  `This Memory needs version ${MEMORY_MIN_VERSION} or later. It did not accept this app's sign-in: ` +
  "update Companion Memory in your Hub, then try again. If it is up to date, sign out and sign in again.";

export const MEMORY_SIGNED_OUT = "Not signed in to the CI Portal.";

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Words for a Memory that did not answer, by how the Portal says it is reached. */
export function unreachableMessage(
  memory: PortalMemory,
  networkError?: string,
): string {
  const host = hostOf(memory.url);
  if (memory.reach === "this-machine")
    return 'Your Memory is set to "This machine only", so no other device can reach it. Change how it is reached in your Hub to read it here.';
  if (memory.reach === "private-vpn")
    return `Your Memory is on your Private VPN, at ${host}. Connect this device to your Private VPN, then try again.`;
  return `Couldn't reach your Memory at ${host}${networkError ? `: ${networkError}` : "."}`;
}

/**
 * True when a proxy in front of Memory answered for it because Memory did not: Bad Gateway, Service
 * Unavailable or Gateway Timeout from the Hub, or one of Cloudflare's origin errors (520 to 530; a
 * tunnel whose Hub is offline answers 530).
 */
function proxyAnsweredForMemory(status: number): boolean {
  return (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    (status >= 520 && status <= 530)
  );
}

/** Words for a Memory that a proxy answered for (proxyAnsweredForMemory). */
export function notAnsweringMessage(memory: PortalMemory, status: number): string {
  return `Couldn't reach your Memory at ${hostOf(memory.url)}: it did not answer (HTTP ${status}). Its Hub may be off or offline.`;
}

function failure<T>(problem: MemoryProblem, error: string): MemoryReading<T> {
  return { value: null, error, problem };
}

/** Memory refused the credentials: HTTP 401, or (as it answers GraphQL) an UNAUTHENTICATED error with HTTP 200. */
function unauthorized(reply: HttpReply): boolean {
  return reply.status === 401 || saysUnauthenticated(reply.body);
}

/**
 * Reads the person's history from the Memory the CI Portal lists for their sign-in (companion-unity:
 * MemoryConnection.UseBearer and BearerGraphqlAsync). Each call asks the token source for the access
 * token and sends it as `Authorization: Bearer` with nothing else, to `{memory}/api/graphql`.
 *
 * When Memory refuses the token (HTTP 401, or UNAUTHENTICATED in a 200), the source is asked for one
 * renewal and the call is retried once with the new token. A token still refused after that is not
 * renewed again: the next call with it gets the refusal at once, so a Memory that will not take the
 * person's tokens never spends the Portal's one-time refresh tokens call after call. It is still
 * sent, so a Memory updated meanwhile can accept it.
 *
 * Memory's CORS allows the Android and iOS apps' origins only, so this goes over the transport the
 * sign-in uses: native HTTP there. Nothing is stored or logged.
 */
export class PortalMemoryClient {
  readonly memory: PortalMemory;
  private readonly bearer: BearerTokenSource;
  private readonly transport: HttpTransport;
  private readonly now: () => number;
  /** A token Memory refused even after a renewal: not renewed again. */
  private refusedToken: string | null = null;

  constructor(
    memory: PortalMemory,
    bearer: BearerTokenSource,
    transport: HttpTransport,
    now: () => number = Date.now,
  ) {
    this.memory = memory;
    this.bearer = bearer;
    this.transport = transport;
    this.now = now;
  }

  /** `{memory}/api/graphql`. */
  get graphqlUrl(): string {
    return `${this.memory.url.replace(/\/+$/, "")}${GATEWAY_GRAPHQL_PATH}`;
  }

  /** Days with events, newest first, from `firstDay` to `lastDay` inclusive (`yyyy-MM-dd`). */
  activityDays(
    firstDay: string,
    lastDay: string,
  ): Promise<MemoryReading<ActivityDay[]>> {
    return this.query(
      activityDaysRequest(firstDay, lastDay),
      parseActivityDays,
    );
  }

  /** Events with a place between two instants (epoch ms), in time order or newest first; `after` continues a page. */
  dayEvents(
    startMs: number,
    endMs: number,
    after: string | null = null,
    first: number = PAGE_SIZE,
    newestFirst = false,
  ): Promise<MemoryReading<EventPage>> {
    const issued = this.now();
    return this.query(
      dayEventsRequest(startMs, endMs, after, first, newestFirst),
      (body) => parseEvents(body, issued),
    );
  }

  /** Events near a point, newest first, and the places the person knows there. */
  hereBefore(
    lat: number,
    lon: number,
    radiusM: number = HERE_BEFORE_RADIUS_M,
  ): Promise<MemoryReading<HereBefore>> {
    const issued = this.now();
    return this.query(hereBeforeRequest(lat, lon, radiusM), (body) =>
      parseHereBefore(body, issued),
    );
  }

  /** Events at a place whose name holds `words`, newest first (memoryHistory.searchRequest). */
  search(
    words: string,
    options: SearchOptions = {},
  ): Promise<MemoryReading<EventPage>> {
    const issued = this.now();
    return this.query(searchRequest(words, options), (body) =>
      parseEvents(body, issued),
    );
  }

  /** One event by its id. */
  event(id: string): Promise<MemoryReading<MemoryEvent>> {
    const issued = this.now();
    return this.query(eventRequest(id), (body) => parseEvent(body, issued));
  }

  /** The trail between two instants (epoch ms), at most {@link MAX_TRAIL_POINTS} points. */
  trail(
    startMs: number,
    endMs: number,
    maxPoints: number = MAX_TRAIL_POINTS,
  ): Promise<MemoryReading<Trail>> {
    return this.query(trailRequest(startMs, endMs, maxPoints), parseTrail);
  }

  /** Fresh signatures for photo and video links, in the order given; null where Memory no longer has the file. */
  refreshMedia(
    links: readonly string[],
  ): Promise<MemoryReading<(string | null)[]>> {
    return this.query(refreshMediaRequest(links), parseRefreshedLinks);
  }

  private async query<T>(
    request: GraphqlRequest,
    parse: (body: unknown) => MemoryAnswer<T>,
  ): Promise<MemoryReading<T>> {
    // The Portal lists a This machine only Memory under a name with no address record: nothing to try.
    if (this.memory.reach === "this-machine")
      return failure("unreachable", unreachableMessage(this.memory));
    const { reply, token } = await this.post(JSON.stringify(request));
    if (!token) return failure("signedOut", MEMORY_SIGNED_OUT);
    if (reply.status === 0)
      return failure(
        "unreachable",
        unreachableMessage(this.memory, reply.networkError),
      );
    // A Memory that answers with its own GraphQL errors keeps them (below), whatever the status.
    if (proxyAnsweredForMemory(reply.status) && !readErrors(reply.body))
      return failure(
        "unreachable",
        notAnsweringMessage(this.memory, reply.status),
      );
    if (unauthorized(reply) || reply.status === 403)
      return failure("refused", MEMORY_TOO_OLD);
    const answer = parse(reply.body);
    if (
      answer.value === null &&
      (answer.errorCode === "UNAUTHENTICATED" ||
        answer.errorCode === "FORBIDDEN")
    )
      return failure("refused", MEMORY_TOO_OLD);
    if (reply.status < 200 || reply.status >= 300)
      return failure(
        "failed",
        readErrors(reply.body)?.message ??
          `Your Memory answered HTTP ${reply.status}.`,
      );
    if (answer.value === null)
      return failure("failed", answer.error ?? "Your Memory gave no answer.");
    return { value: answer.value, error: answer.error, problem: null };
  }

  private async tokenOf(): Promise<string | null> {
    try {
      return (await this.bearer.getAccessToken()) || null;
    } catch {
      return null;
    }
  }

  private send(body: string, token: string): Promise<HttpReply> {
    return this.transport.request({
      method: "POST",
      url: this.graphqlUrl,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body,
      timeoutMs: MEMORY_TIMEOUT_MS,
    });
  }

  /** The POST, with one renewal and one retry when Memory refuses a token it has not refused before. */
  private async post(
    body: string,
  ): Promise<{ reply: HttpReply; token: string | null }> {
    let token = await this.tokenOf();
    if (!token) return { reply: { status: 401, body: null }, token: null };
    let reply = await this.send(body, token);
    if (unauthorized(reply) && token !== this.refusedToken) {
      let renewed = false;
      try {
        renewed = await this.bearer.renewAfterUnauthorized(token);
      } catch {
        renewed = false;
      }
      const fresh = renewed ? await this.tokenOf() : null;
      if (fresh) {
        token = fresh;
        reply = await this.send(body, fresh);
      }
      if (unauthorized(reply)) this.refusedToken = token;
    }
    return { reply, token };
  }
}
