/**
 * Stand-ins for tests of the CI Portal sign-in and of Companion Memory read with it: a transport
 * that records what it was asked and answers from a function, and unsigned JWTs with the claims a
 * test needs. Hosts are example.com names. memory/memory.fake.ts has a sign-in to read Memory with.
 */
import type {
  HttpReply,
  HttpRequest,
  HttpTransport,
  HttpTransportKind,
} from "./httpTransport";
import {
  AVATAR_CLIENT_ID,
  type PortalDeviceSession,
  type PortalProfile,
} from "./portalDeviceAuth";

export const MEMORY_AUDIENCE = "urn:ci:device:memory-1";

export const PROFILE: PortalProfile = {
  subject: "person-1",
  name: "Test Person",
  email: null,
  picture: null,
};

export interface FakeTransport extends HttpTransport {
  readonly requests: HttpRequest[];
}

export function fakeTransport(
  kind: HttpTransportKind,
  answer: (request: HttpRequest) => HttpReply | Promise<HttpReply> = () => ({
    status: 404,
    body: null,
  }),
): FakeTransport {
  const requests: HttpRequest[] = [];
  return {
    kind,
    requests,
    async request(request) {
      requests.push(request);
      return answer(request);
    },
  };
}

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** An unsigned JWT in compact form with these claims (the device reads claims without checking signatures). */
export function jwt(payload: Record<string, unknown>): string {
  return `${base64Url({ alg: "EdDSA", typ: "JWT" })}.${base64Url(payload)}.c2lnbmF0dXJl`;
}

/** An access token as the Portal issues one to this app: for the Memory `audience`, or for none. */
export function accessToken(
  label: string,
  audience: string | null = MEMORY_AUDIENCE,
): string {
  return jwt({
    sub: PROFILE.subject,
    aud: audience ? [AVATAR_CLIENT_ID, audience] : AVATAR_CLIENT_ID,
    jti: label,
  });
}

export function deviceSession(
  overrides: Partial<PortalDeviceSession> = {},
): PortalDeviceSession {
  return {
    accessToken: accessToken("access-1"),
    refreshToken: "refresh-1",
    expiresAt: Date.now() + 3_600_000,
    scope: "openid profile email history",
    profile: PROFILE,
    ...overrides,
  };
}

/** A promise and the functions that settle it. */
export function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
