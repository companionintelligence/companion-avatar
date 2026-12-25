import { describe, expect, it } from "vitest";

import {
  jwtAudiences,
  jwtPayload,
  memoryAudienceOf,
  oauthError,
  readTokenReply,
} from "./portalTokens";
import { jwt } from "./portal.fake";

describe("memoryAudienceOf", () => {
  it("finds the Memory the person picked in the token's audience, as Compass does", () => {
    expect(
      memoryAudienceOf(
        jwt({ aud: ["companion-unity-avatar", "urn:ci:device:dev-42"] }),
      ),
    ).toBe("urn:ci:device:dev-42");
    expect(memoryAudienceOf(jwt({ aud: "urn:ci:device:dev-42" }))).toBe(
      "urn:ci:device:dev-42",
    );
  });

  it("takes the first Memory audience and skips a bare prefix", () => {
    expect(
      memoryAudienceOf(
        jwt({
          aud: [
            "companion-unity-avatar",
            "urn:ci:device:",
            "urn:ci:device:a",
            "urn:ci:device:b",
          ],
        }),
      ),
    ).toBe("urn:ci:device:a");
  });

  it("is null for a sign-in that names no Memory, or a token that is not a JWT", () => {
    expect(memoryAudienceOf(jwt({ aud: "companion-unity-avatar" }))).toBeNull();
    expect(
      memoryAudienceOf(
        jwt({ aud: ["companion-unity-avatar", "urn:ci:hub:dev-42"] }),
      ),
    ).toBeNull();
    expect(memoryAudienceOf("opaque-token")).toBeNull();
    expect(memoryAudienceOf(null)).toBeNull();
  });
});

describe("jwtPayload", () => {
  it("reads base64url payloads, padded or not", () => {
    const token = jwt({ sub: "person-1", aud: ["a", "b"] });
    const [header, payload, signature] = token.split(".");
    expect(jwtPayload(token)).toEqual({ sub: "person-1", aud: ["a", "b"] });
    expect(
      jwtPayload(
        `${header}.${payload}${"=".repeat((4 - (payload.length % 4)) % 4)}.${signature}`,
      ),
    ).toEqual({
      sub: "person-1",
      aud: ["a", "b"],
    });
    expect(jwtAudiences(token)).toEqual(["a", "b"]);
  });

  it("refuses what is not a JWS with a JSON object payload", () => {
    const encode = (text: string) => btoa(text).replace(/=+$/, "");
    expect(jwtPayload("a.b")).toBeNull();
    expect(jwtPayload(`.${encode("{}")}.s`)).toBeNull();
    expect(jwtPayload(`h.${encode("[1,2]")}.s`)).toBeNull();
    expect(jwtPayload(`h.${encode("not json")}.s`)).toBeNull();
    expect(jwtPayload("h.a.s")).toBeNull();
    expect(jwtPayload("h.!!!.s")).toBeNull();
    expect(jwtPayload(`h.${"A".repeat(17_000)}.s`)).toBeNull();
  });
});

describe("readTokenReply", () => {
  const now = Date.UTC(2026, 11, 8, 12);

  it("counts the expiry from this device's clock and keeps the refresh token and scope", () => {
    expect(
      readTokenReply(
        {
          access_token: "access",
          token_type: "Bearer",
          expires_in: 3600,
          refresh_token: "refresh",
          scope: "  openid history ",
        },
        now,
      ),
    ).toEqual({
      accessToken: "access",
      refreshToken: "refresh",
      expiresAt: now + 3_600_000,
      scope: "openid history",
    });
  });

  it("takes a lower-case token type, and no refresh token or scope", () => {
    expect(
      readTokenReply(
        { access_token: "access", token_type: "bearer", expires_in: 60 },
        now,
      ),
    ).toEqual({
      accessToken: "access",
      refreshToken: null,
      expiresAt: now + 60_000,
      scope: null,
    });
  });

  it("refuses an answer with no access token or another token type", () => {
    expect(readTokenReply({ token_type: "Bearer" }, now)).toBeNull();
    expect(
      readTokenReply({ access_token: "access", token_type: "mac" }, now),
    ).toBeNull();
    expect(readTokenReply("access", now)).toBeNull();
  });

  it("caps an absurd lifetime at ten years", () => {
    expect(
      readTokenReply({ access_token: "a", expires_in: 1e12 }, now)?.expiresAt,
    ).toBe(now + 10 * 365 * 86_400 * 1000);
  });
});

describe("oauthError", () => {
  it("reads an OAuth refusal's code", () => {
    expect(oauthError({ error: "invalid_grant" })).toBe("invalid_grant");
    expect(oauthError({ error: "" })).toBeNull();
    expect(oauthError(null)).toBeNull();
  });
});
