import { useSyncExternalStore } from "react";
import { History } from "lucide-react";

import { memoryHistoryEnabled } from "../../config/featureFlags";
import { HISTORY_DAYS } from "../../services/memory/memoryHistory";
import {
  portalMemoryHistory,
  type DaySummary,
  type PortalMemoryHistory,
} from "../../services/memory/portalMemoryHistory";

function dayLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function timeLabel(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function distanceLabel(metres: number): string {
  if (metres < 1000) return `${Math.round(metres)} m`;
  return `${(metres / 1000).toFixed(metres < 10_000 ? 1 : 0)} km`;
}

const noteStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  color: "var(--muted-foreground)",
};
const smallStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  color: "var(--muted-foreground)",
};
const listStyle: React.CSSProperties = {
  listStyle: "none",
  margin: 0,
  padding: 0,
  display: "grid",
  gap: "0.35rem",
};

function DayDetails({ day }: { day: DaySummary }) {
  return (
    <>
      {day.places.length === 0 ? (
        <div style={noteStyle}>No places recorded this day.</div>
      ) : (
        <ul aria-label="Places" style={listStyle}>
          {day.places.map((place) => (
            <li
              key={place.name}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "0.5rem",
                fontSize: "0.82rem",
                color: "var(--card-foreground)",
              }}
            >
              <span>{place.name}</span>
              <span style={smallStyle}>
                {[
                  place.firstMs !== null ? timeLabel(place.firstMs) : null,
                  place.visits > 1 ? `${place.visits} times` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {day.moreEvents && (
        <div style={smallStyle}>
          Places from the first {day.events} events of the day.
        </div>
      )}
      <div aria-label="Trail" style={noteStyle}>
        {day.trail
          ? `Trail: about ${distanceLabel(day.trail.distanceM)}, ${timeLabel(day.trail.startMs)} to ${timeLabel(day.trail.endMs)}.`
          : "No trail recorded this day."}
      </div>
      {day.trail?.truncated && (
        <div style={smallStyle}>The trail has more points than were read.</div>
      )}
      {day.error && (
        <div
          role="alert"
          style={{ fontSize: "0.75rem", color: "var(--destructive)" }}
        >
          {day.error}
        </div>
      )}
    </>
  );
}

/**
 * Settings' History section: the person's recent days from their Companion
 * Memory, read with their CI Portal sign-in, and a day's places and trail.
 * Behind the VITE_MEMORY_HISTORY_ENABLED build flag, off by default; see
 * docs/PORTAL-MEMORY.md for which builds can read a Memory.
 */
export function MemoryHistorySection({
  isXR,
  history = portalMemoryHistory,
  enabled = memoryHistoryEnabled(),
}: {
  isXR: boolean;
  /** The view's state; tests pass their own. */
  history?: PortalMemoryHistory;
  /** Default: the VITE_MEMORY_HISTORY_ENABLED build flag. */
  enabled?: boolean;
}) {
  const view = useSyncExternalStore(
    history.subscribe,
    history.getSnapshot,
    history.getSnapshot,
  );
  if (!enabled) return null;

  const headerStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: "0.4rem",
    margin: "0.5rem 0 0.6rem",
    fontSize: "0.72rem",
    fontWeight: 700,
    letterSpacing: "0.12em",
    textTransform: "uppercase",
    color: "var(--muted-foreground)",
  };
  const quietButtonStyle: React.CSSProperties = {
    width: "fit-content",
    minHeight: "2.75rem",
    padding: isXR ? "0.7rem 0.85rem" : "0.55rem 0.7rem",
    border: "0.0625rem solid var(--border)",
    borderRadius: "var(--radius-md)",
    background: "transparent",
    color: "var(--card-foreground)",
    fontSize: "0.82rem",
    cursor: "pointer",
  };
  const primaryButtonStyle: React.CSSProperties = {
    ...quietButtonStyle,
    border: "0.0625rem solid var(--primary)",
    background: "var(--primary)",
    color: "var(--primary-foreground)",
    fontWeight: 600,
  };
  const dayButtonStyle: React.CSSProperties = {
    ...quietButtonStyle,
    width: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    textAlign: "left",
  };
  const canRetry =
    view.status === "notFound" ||
    view.status === "tooOld" ||
    view.status === "unreachable" ||
    view.status === "error";

  return (
    <section aria-label="History" style={{ marginBottom: "1rem" }}>
      <h3 style={headerStyle}>
        <History size={13} aria-hidden />
        History
      </h3>
      <div
        style={{
          display: "grid",
          gap: "0.65rem",
          padding: "0.8rem",
          borderRadius: "var(--radius-md)",
          border: "0.0625rem solid var(--border)",
          background: "color-mix(in srgb, var(--popover) 75%, transparent)",
        }}
      >
        {view.status !== "ready" ? (
          <>
            <div role={canRetry ? "alert" : "status"} style={noteStyle}>
              {view.status === "idle"
                ? `Your last ${HISTORY_DAYS} days from your Companion Memory: the places you went and your trail.`
                : view.message}
            </div>
            {view.status === "idle" && (
              <button
                type="button"
                onClick={() => void history.load()}
                style={primaryButtonStyle}
              >
                Show history
              </button>
            )}
            {canRetry && (
              <button
                type="button"
                onClick={() => void history.load()}
                style={quietButtonStyle}
              >
                Try again
              </button>
            )}
          </>
        ) : view.openDay ? (
          <>
            <button
              type="button"
              onClick={() => history.closeDay()}
              style={quietButtonStyle}
            >
              All days
            </button>
            <div
              style={{
                fontSize: "0.9rem",
                fontWeight: 600,
                color: "var(--card-foreground)",
              }}
            >
              {dayLabel(view.openDay)}
            </div>
            {view.dayLoading || !view.day ? (
              <div role="status" style={noteStyle}>
                Reading the day…
              </div>
            ) : (
              <DayDetails day={view.day} />
            )}
          </>
        ) : (
          <>
            <div style={smallStyle}>
              {view.memory?.name
                ? `From your Memory on ${view.memory.name}.`
                : "From your Memory."}
            </div>
            {view.message && (
              <div role="alert" style={smallStyle}>
                {view.message}
              </div>
            )}
            {view.days.length === 0 ? (
              <div style={noteStyle}>
                Nothing in your Memory from the last {HISTORY_DAYS} days.
              </div>
            ) : (
              <ul aria-label="Recent days" style={listStyle}>
                {view.days.map((day) => (
                  <li key={day.date}>
                    <button
                      type="button"
                      onClick={() => void history.openDay(day.date)}
                      style={dayButtonStyle}
                    >
                      <span>{dayLabel(day.date)}</span>
                      <span style={smallStyle}>
                        {day.count === 1 ? "1 record" : `${day.count} records`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => void history.load()}
              style={quietButtonStyle}
            >
              Refresh
            </button>
          </>
        )}
      </div>
    </section>
  );
}
