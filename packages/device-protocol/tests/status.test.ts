import { describe, expect, it } from "vitest";
import { DEFAULT_TIMING, deriveDeviceStatus, evaluateHeartbeatTransition, secondsBetween } from "../src/index.js";

const now = new Date("2026-11-08T12:00:00Z");
const secondsAgo = (s: number) => new Date(now.getTime() - s * 1000);

describe("deriveDeviceStatus", () => {
  it("reports NEVER_SEEN and UNKNOWN power for a device that has not connected", () => {
    const status = deriveDeviceStatus({ lastSeenAt: null, lastMeasurement: null }, now);
    expect(status).toMatchObject({ connectivityState: "NEVER_SEEN", powerState: "UNKNOWN", isStale: true });
  });

  it("reports POWER_AVAILABLE only while the device is recently seen", () => {
    const status = deriveDeviceStatus(
      {
        lastSeenAt: secondsAgo(10),
        lastMeasurement: { measuredAt: secondsAgo(10), estimatedMainsVoltage: 230, quality: "estimated" },
      },
      now,
    );
    expect(status).toMatchObject({ connectivityState: "ONLINE", powerState: "POWER_AVAILABLE", isStale: false });
  });

  it("never reports a silent device as a confirmed outage", () => {
    const status = deriveDeviceStatus({ lastSeenAt: secondsAgo(600), lastMeasurement: null }, now);
    expect(status.connectivityState).toBe("OFFLINE");
    expect(status.powerState).toBe("DEVICE_OFFLINE");
    expect(status.powerState).not.toBe("POWER_AVAILABLE");
  });

  it("treats the exact offline threshold as still online", () => {
    const status = deriveDeviceStatus({ lastSeenAt: secondsAgo(DEFAULT_TIMING.offlineThresholdSeconds), lastMeasurement: null }, now);
    expect(status.connectivityState).toBe("ONLINE");
  });

  it("flags a reading as stale independently of connectivity", () => {
    const status = deriveDeviceStatus(
      {
        lastSeenAt: secondsAgo(5),
        lastMeasurement: {
          measuredAt: secondsAgo(DEFAULT_TIMING.staleReadingSeconds + 1),
          estimatedMainsVoltage: 230,
          quality: "estimated",
        },
      },
      now,
    );
    expect(status.connectivityState).toBe("ONLINE");
    expect(status.isStale).toBe(true);
  });

  it("clamps clock skew (a 'last seen' in the future) to zero seconds", () => {
    const status = deriveDeviceStatus({ lastSeenAt: new Date(now.getTime() + 60_000), lastMeasurement: null }, now);
    expect(status.secondsSinceLastSeen).toBe(0);
  });
});

describe("secondsBetween", () => {
  it("never returns a negative value", () => {
    expect(secondsBetween(new Date(2000), new Date(1000))).toBe(0);
  });
});
