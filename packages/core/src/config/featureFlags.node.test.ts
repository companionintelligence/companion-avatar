import { describe, expect, it } from "vitest";

import { memoryHistoryEnabled } from "./featureFlags";

describe("memoryHistoryEnabled", () => {
  it('is off unless VITE_MEMORY_HISTORY_ENABLED is exactly "true"', () => {
    expect(memoryHistoryEnabled({})).toBe(false);
    expect(memoryHistoryEnabled({ VITE_MEMORY_HISTORY_ENABLED: "1" })).toBe(
      false,
    );
    expect(memoryHistoryEnabled({ VITE_MEMORY_HISTORY_ENABLED: "TRUE" })).toBe(
      false,
    );
    expect(memoryHistoryEnabled({ VITE_MEMORY_HISTORY_ENABLED: "true" })).toBe(
      true,
    );
  });

  it("is off in a default build", () => {
    expect(memoryHistoryEnabled()).toBe(false);
  });
});
