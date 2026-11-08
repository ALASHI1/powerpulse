import type {
  ConnectivityState,
  MeasurementQuality,
  PowerState,
} from "@powerpulse/shared-types";
import { DEFAULT_TIMING, type TimingConfig } from "./config.js";

export interface MeasurementSnapshot {
  readonly measuredAt: Date;
  readonly estimatedMainsVoltage: number | null;
  readonly quality: MeasurementQuality;
}

export interface DeviceStatusInput {
  /** Most recent heartbeat (or any authenticated device message) received. */
  readonly lastSeenAt: Date | null;
  readonly lastMeasurement: MeasurementSnapshot | null;
}

export interface DeviceStatus {
  readonly connectivityState: ConnectivityState;
  readonly powerState: PowerState;
  readonly isStale: boolean;
  readonly secondsSinceLastSeen: number | null;
}

/**
 * Derives device status from raw timestamps.
 *
 * Key rule: a silent device never produces POWER_AVAILABLE, and a silent device is
 * never reported as a confirmed outage. Silence yields DEVICE_OFFLINE (connectivity lost,
 * power unknown) or UNKNOWN (never seen).
 */
export function deriveDeviceStatus(
  input: DeviceStatusInput,
  now: Date,
  timing: TimingConfig = DEFAULT_TIMING,
): DeviceStatus {
  const { lastSeenAt, lastMeasurement } = input;

  if (lastSeenAt === null) {
    return {
      connectivityState: "NEVER_SEEN",
      powerState: "UNKNOWN",
      isStale: true,
      secondsSinceLastSeen: null,
    };
  }

  const secondsSinceLastSeen = secondsBetween(lastSeenAt, now);
  const online = secondsSinceLastSeen <= timing.offlineThresholdSeconds;

  const isStale =
    lastMeasurement === null ||
    secondsBetween(lastMeasurement.measuredAt, now) > timing.staleReadingSeconds;

  return {
    connectivityState: online ? "ONLINE" : "OFFLINE",
    powerState: online ? "POWER_AVAILABLE" : "DEVICE_OFFLINE",
    isStale,
    secondsSinceLastSeen,
  };
}

/** Whole seconds between two instants, never negative (clock skew is clamped to 0). */
export function secondsBetween(earlier: Date, later: Date): number {
  return Math.max(0, Math.floor((later.getTime() - earlier.getTime()) / 1000));
}
