import { describe, expect, it } from "vitest";
import { DEFAULT_TIMING, evaluateHeartbeatTransition } from "../src/index.js";

const receivedAt = new Date("2026-11-08T12:00:00Z");
const secondsBefore = (s: number) => new Date(receivedAt.getTime() - s * 1000);

describe("evaluateHeartbeatTransition", () => {
  it("emits DEVICE_ONLINE on first contact and no restoration candidate", () => {
    const events = evaluateHeartbeatTransition({
      previousConnectivity: "NEVER_SEEN",
      previousLastSeenAt: null,
      receivedAt,
    });
    expect(events.map((e) => e.kind)).toEqual(["DEVICE_ONLINE"]);
  });

  it("emits nothing for ordinary heartbeats from an online device", () => {
    const events = evaluateHeartbeatTransition({
      previousConnectivity: "ONLINE",
      previousLastSeenAt: secondsBefore(30),
      receivedAt,
    });
    expect(events).toEqual([]);
  });

  it("emits nothing for a short gap that stayed within the offline threshold", () => {
    const events = evaluateHeartbeatTransition({
      previousConnectivity: "OFFLINE",
      previousLastSeenAt: secondsBefore(DEFAULT_TIMING.offlineThresholdSeconds),
      receivedAt,
    });
    expect(events).toEqual([]);
  });

  it("emits a POWER_RESTORATION_CANDIDATE, never a confirmed restoration, after a long silence", () => {
    const events = evaluateHeartbeatTransition({
      previousConnectivity: "OFFLINE",
      previousLastSeenAt: secondsBefore(300),
      receivedAt,
    });
    const kinds = events.map((e) => e.kind);
    expect(kinds).toContain("POWER_RESTORATION_CANDIDATE");
    expect(kinds).not.toContain("POWER_RESTORED");
    const candidate = events.find((e) => e.kind === "POWER_RESTORATION_CANDIDATE");
    expect(candidate?.detail).toMatch(/cannot be excluded/);
  });
});
