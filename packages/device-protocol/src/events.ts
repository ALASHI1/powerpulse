import type { ConnectivityState, DeviceEventKind } from "@powerpulse/shared-types";
import { DEFAULT_TIMING, type TimingConfig } from "./config.js";
import { secondsBetween } from "./status.js";

export interface TransitionInput {
  /** Connectivity as stored before this heartbeat. */
  readonly previousConnectivity: ConnectivityState;
  readonly previousLastSeenAt: Date | null;
  /** Time of the incoming heartbeat. */
  readonly receivedAt: Date;
}

export interface TransitionEvent {
  readonly kind: DeviceEventKind;
  readonly detail: string;
}

/**
 * Infers events from a heartbeat arriving after a known state.
 *
 * Restoration policy (documented in docs/architecture/power-detection.md):
 *  - A device that comes back after a silent gap longer than the offline threshold
 *    emits POWER_RESTORATION_CANDIDATE. This is a candidate, not a confirmed restoration:
 *    the gap may have been Wi-Fi, router, or internet failure rather than a power cut.
 *  - First-ever contact emits DEVICE_ONLINE only (there was no prior outage to restore from).
 *  - A device that was already ONLINE emits nothing, so ordinary heartbeats never notify.
 */
export function evaluateHeartbeatTransition(
  input: TransitionInput,
  timing: TimingConfig = DEFAULT_TIMING,
): TransitionEvent[] {
  const { previousConnectivity, previousLastSeenAt, receivedAt } = input;

  if (previousConnectivity === "NEVER_SEEN" || previousLastSeenAt === null) {
    return [{ kind: "DEVICE_ONLINE", detail: "First contact from device." }];
  }

  if (previousConnectivity === "ONLINE") {
    return [];
  }

  // Previously OFFLINE. Confirm the gap is long enough to count as an outage-like silence.
  const gapSeconds = secondsBetween(previousLastSeenAt, receivedAt);
  if (gapSeconds <= timing.offlineThresholdSeconds) {
    return [];
  }

  return [
    { kind: "DEVICE_ONLINE", detail: `Reconnected after ${gapSeconds}s of silence.` },
    {
      kind: "POWER_RESTORATION_CANDIDATE",
      detail:
        `Device reappeared after ${gapSeconds}s without contact. ` +
        "Public power is probably available, but Wi-Fi or internet loss cannot be excluded.",
    },
  ];
}
