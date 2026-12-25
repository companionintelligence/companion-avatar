import { afterEach, describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { MemoryHistorySection } from "./MemoryHistorySection";
import type {
  HttpReply,
  HttpRequest,
  HttpTransportKind,
} from "../../services/account/httpTransport";
import {
  accessToken,
  fakeTransport,
  MEMORY_AUDIENCE,
} from "../../services/account/portal.fake";
import { FakeSignIn } from "../../services/memory/memory.fake";
import { PortalMemoryHistory } from "../../services/memory/portalMemoryHistory";

const APPS_URL =
  "https://hub.ci.computer/api/users/me/apps?slug=ci-memory&include=self-hosted";

function apps(app: Record<string, unknown> = {}): HttpReply {
  return {
    status: 200,
    body: {
      apps: [
        {
          url: "https://memory.example.com",
          deviceName: "Home server",
          resource: MEMORY_AUDIENCE,
          ...app,
        },
      ],
    },
  };
}

function operation(request: HttpRequest): string {
  const { query } = JSON.parse(request.body ?? "{}") as { query?: string };
  return /query (\w+)/.exec(query ?? "")?.[1] ?? "";
}

/** A Memory with one day: two events at a cafe and a short trail. */
function memory(request: HttpRequest): HttpReply {
  if (request.url === APPS_URL) return apps();
  switch (operation(request)) {
    case "CompanionCompassActivityDays":
      return {
        status: 200,
        body: {
          data: { activityTimeline: [{ date: "2026-12-07", count: 9 }] },
        },
      };
    case "CompanionCompassEvents":
      return {
        status: 200,
        body: {
          data: {
            search: {
              edges: [
                {
                  node: {
                    id: 1,
                    startTime: "2026-12-07T09:30:00Z",
                    locationName: "Corner Cafe",
                  },
                },
                {
                  node: {
                    id: 2,
                    startTime: "2026-12-07T10:30:00Z",
                    locationName: "Corner Cafe",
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
                  startTime: "2026-12-07T09:00:00Z",
                },
                {
                  latitude: 51.52,
                  longitude: -0.12,
                  startTime: "2026-12-07T11:00:00Z",
                },
              ],
            },
          },
        },
      };
    default:
      return { status: 400, body: null };
  }
}

let history: PortalMemoryHistory | null = null;

function show(
  answer: (request: HttpRequest) => HttpReply = memory,
  {
    kind = "native",
    signedIn = true,
  }: { kind?: HttpTransportKind; signedIn?: boolean } = {},
) {
  const transport = fakeTransport(kind, answer);
  const signIn = new FakeSignIn(transport, accessToken("access-1"));
  if (!signedIn) signIn.set("signedOut");
  history = new PortalMemoryHistory({
    signIn,
    now: () => new Date(2026, 11, 8, 15).getTime(),
  });
  render(<MemoryHistorySection isXR={false} history={history} enabled />);
  return { transport, signIn, history };
}

afterEach(() => {
  history?.dispose();
  history = null;
});

describe("MemoryHistorySection", () => {
  it("shows nothing while the build flag is off", () => {
    const transport = fakeTransport("native", memory);
    history = new PortalMemoryHistory({ signIn: new FakeSignIn(transport) });
    const { container } = render(
      <MemoryHistorySection isXR={false} history={history} enabled={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("is off by default", () => {
    const transport = fakeTransport("native", memory);
    history = new PortalMemoryHistory({ signIn: new FakeSignIn(transport) });
    const { container } = render(
      <MemoryHistorySection isXR={false} history={history} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("asks to sign in first", () => {
    const { transport } = show(memory, { signedIn: false });
    expect(screen.getByRole("region", { name: "History" })).toHaveTextContent(
      "Sign in to your Companion account to see your history.",
    );
    expect(
      screen.queryByRole("button", { name: "Show history" }),
    ).not.toBeInTheDocument();
    expect(transport.requests).toHaveLength(0);
  });

  it("says only the Android and iOS apps can read history in other builds", () => {
    const { transport } = show(memory, { kind: "browser" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "only the Android and iOS apps can read your history",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(transport.requests).toHaveLength(0);
  });

  it("lists the recent days, and opens one to its places and trail", async () => {
    const user = userEvent.setup();
    show();

    await user.click(screen.getByRole("button", { name: "Show history" }));
    const days = await screen.findByRole("list", { name: "Recent days" });
    expect(
      screen.getByText("From your Memory on Home server."),
    ).toBeInTheDocument();
    const day = within(days).getByRole("button");
    expect(day).toHaveTextContent("9 records");

    await user.click(day);
    const places = await screen.findByRole("list", { name: "Places" });
    expect(within(places).getByText("Corner Cafe")).toBeInTheDocument();
    expect(within(places).getByText(/2 times/)).toBeInTheDocument();
    expect(screen.getByLabelText("Trail")).toHaveTextContent(
      /^Trail: about 2\.2 km, .+ to .+\.$/,
    );

    await user.click(screen.getByRole("button", { name: "All days" }));
    expect(
      await screen.findByRole("list", { name: "Recent days" }),
    ).toBeInTheDocument();
  });

  it("says when the Portal lists no Memory for the sign-in, and can try again", async () => {
    const user = userEvent.setup();
    const { transport } = show((request) =>
      request.url === APPS_URL
        ? { status: 200, body: { apps: [] } }
        : memory(request),
    );

    await user.click(screen.getByRole("button", { name: "Show history" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The CI Portal lists no Memory for this account.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("alert");
    expect(
      transport.requests.filter((request) => request.url === APPS_URL),
    ).toHaveLength(2);
  });

  it("says the Memory is too old when it refuses the sign-in", async () => {
    const user = userEvent.setup();
    show((request) =>
      request.url === APPS_URL
        ? apps()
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

    await user.click(screen.getByRole("button", { name: "Show history" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This Memory needs version 2026.12.5 or later.",
    );
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("asks to join the Private VPN when the Memory there does not answer", async () => {
    const user = userEvent.setup();
    show((request) =>
      request.url === APPS_URL
        ? apps({
            url: "https://memory.vpn.example.com:8443",
            reach: "private-vpn",
          })
        : { status: 0, body: null, networkError: "timed out" },
    );

    await user.click(screen.getByRole("button", { name: "Show history" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your Memory is on your Private VPN, at memory.vpn.example.com:8443. Connect this device to your Private VPN, then try again.",
    );
  });
});
