import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import type { PortalAccountSnapshot } from "../../services/account/portalAccountSession";

const session = vi.hoisted(() => ({
  snapshot: null as unknown as PortalAccountSnapshot,
}));
const browser = vi.hoisted(() => ({ open: vi.fn(async (_options: unknown) => {}) }));

vi.mock("@capacitor/browser", () => ({ Browser: browser }));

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

const inIPhoneApp = () =>
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "ios" });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  browser.open.mockClear();
});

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

  it("says that signing in is optional", () => {
    session.snapshot = { ...signedIn, status: "signedOut", profile: null, expiresAt: null, renews: false };
    render(<AccountSettings isXR={false} />);

    expect(screen.getByRole("region", { name: "Companion account" })).toHaveTextContent(
      "Optional: chat, reports and settings work without an account.",
    );
  });

  it("opens the deletion page in the in-app browser inside the iPhone app", () => {
    inIPhoneApp();
    session.snapshot = signedIn;
    render(<AccountSettings isXR={false} />);

    const followed = fireEvent.click(screen.getByRole("link", { name: "Delete account" }));

    expect(followed).toBe(false);
    expect(browser.open).toHaveBeenCalledWith({ url: ACCOUNT_DELETION_URL, presentationStyle: "fullscreen" });
  });

  it("gives the page's address when the in-app browser cannot open it", async () => {
    inIPhoneApp();
    browser.open.mockRejectedValueOnce(new Error("no browser"));
    session.snapshot = signedIn;
    render(<AccountSettings isXR={false} />);

    fireEvent.click(screen.getByRole("link", { name: "Delete account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("hub.ci.computer/user-settings");
  });

  it("leaves the link to the browser on the web", () => {
    session.snapshot = signedIn;
    render(<AccountSettings isXR={false} />);

    expect(fireEvent.click(screen.getByRole("link", { name: "Delete account" }))).toBe(true);
    expect(browser.open).not.toHaveBeenCalled();
  });
});
