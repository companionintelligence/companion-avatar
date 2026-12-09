import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import type { PortalAccountSnapshot } from "../../services/account/portalAccountSession";

const session = vi.hoisted(() => ({
  snapshot: null as unknown as PortalAccountSnapshot,
}));

vi.mock("../../services/account/portalAccountSession", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../services/account/portalAccountSession")>()),
  portalAccountSession: {
    subscribe: () => () => {},
    getSnapshot: () => session.snapshot,
    signOut: vi.fn(),
  },
}));

const { AccountSettings, ACCOUNT_DELETION_URL } = await import("./AccountSettings");

const signedIn: PortalAccountSnapshot = {
  status: "signedIn",
  profile: { subject: "user-1", name: "Demo Person", email: "demo@example.com", picture: null },
  devicePrompt: null,
  message: null,
  expiresAt: Date.now() + 3_600_000,
  renews: true,
};

afterEach(cleanup);

describe("AccountSettings", () => {
  it("links a signed-in person to the Portal page that deletes their account", () => {
    session.snapshot = signedIn;
    render(<AccountSettings isXR={false} />);

    const link = screen.getByRole("link", { name: "Delete account" });
    expect(link.getAttribute("href")).toBe(ACCOUNT_DELETION_URL);
    expect(ACCOUNT_DELETION_URL).toBe("https://hub.ci.computer/user-settings");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("offers no deletion link before anyone signs in", () => {
    session.snapshot = { ...signedIn, status: "signedOut", profile: null, expiresAt: null, renews: false };
    render(<AccountSettings isXR={false} />);

    expect(screen.queryByRole("link", { name: "Delete account" })).toBeNull();
  });
});
