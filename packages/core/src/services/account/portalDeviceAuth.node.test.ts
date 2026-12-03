import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AVATAR_CLIENT_ID,
  PORTAL_ORIGIN,
  signInWithPortalDeviceCode,
} from "./portalDeviceAuth";

afterEach(() => vi.unstubAllGlobals());

describe("Portal device sign-in", () => {
  it("uses the registered Avatar client and exchanges its token for the OIDC profile", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        requests.push({ url, init });
        if (url.endsWith("/device/code")) {
          return new Response(
            JSON.stringify({
              device_code: "private-device-code",
              user_code: "ABCD1234",
              verification_uri: `${PORTAL_ORIGIN}/device`,
              verification_uri_complete: `${PORTAL_ORIGIN}/device?user_code=ABCD1234`,
              expires_in: 60,
              interval: 1,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url.endsWith("/device/token")) {
          return new Response(
            JSON.stringify({
              access_token: "short-lived-access-token",
              expires_in: 900,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            sub: "portal-subject",
            name: "Avatar User",
            email: "avatar@example.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const progress: unknown[] = [];
    const signIn = signInWithPortalDeviceCode(
      new AbortController().signal,
      (item) => progress.push(item),
    );
    const session = await signIn;

    expect(AVATAR_CLIENT_ID).toBe("companion-unity-avatar");
    expect(JSON.parse(String(requests[0].init?.body))).toMatchObject({
      client_id: AVATAR_CLIENT_ID,
      scope: "openid profile email",
    });
    expect(JSON.parse(String(requests[1].init?.body))).toMatchObject({
      client_id: AVATAR_CLIENT_ID,
      device_code: "private-device-code",
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    expect(requests[2].init?.headers).toMatchObject({
      Authorization: "Bearer short-lived-access-token",
    });
    expect(session.profile).toMatchObject({
      subject: "portal-subject",
      name: "Avatar User",
      email: "avatar@example.com",
    });
    expect(session.accessToken).toBe("short-lived-access-token");
    expect(progress).toHaveLength(1);
  });
});
