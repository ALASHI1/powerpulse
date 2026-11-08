/**
 * SIMULATED device behaviour. Pure functions only: no network, no clocks.
 *
 * Everything this module produces is simulated. It is NOT evidence that the physical
 * voltage-sensing circuit or the ESP32 firmware behaves this way.
 */
import { DEFAULT_TIMING, type TimingConfig } from "@powerpulse/device-protocol";
import type { Heartbeat, MeasurementQuality, Telemetry } from "@powerpulse/shared-types";

export const NOMINAL_VOLTAGE_V = 230;
/** Readings outside this band are reported as out_of_range (still sent, but flagged). */
export const OPERATING_RANGE_V = { min: 180, max: 260 } as const;

export type Segment =
  | { readonly kind: "online"; readonly durationSeconds: number }
  /** Device is unpowered OR cut off from the network. The simulator cannot tell which. */
  | { readonly kind: "silent"; readonly durationSeconds: number };

export interface ScenarioOptions {
  readonly deviceId: string;
  readonly firmwareVersion: string;
  readonly startAt: Date;
  readonly segments: readonly Segment[];
  /** Max +/- deviation from nominal voltage while online. */
  readonly voltageSpreadV?: number;
  /** Seed for deterministic voltage fluctuation. */
  readonly seed?: number;
  readonly timing?: TimingConfig;
}

export type SimulatedAction =
  | { readonly atMs: number; readonly kind: "heartbeat"; readonly payload: Heartbeat }
  | { readonly atMs: number; readonly kind: "telemetry"; readonly payload: Telemetry };

/** Small deterministic PRNG (mulberry32) so scenarios replay identically. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function classifyQuality(voltage: number): MeasurementQuality {
  return voltage >= OPERATING_RANGE_V.min && voltage <= OPERATING_RANGE_V.max ? "estimated" : "out_of_range";
}

/**
 * Expands segments into timestamped actions. Heartbeats and telemetry fire on the configured
 * intervals only while the device is online. Silent segments produce nothing at all, which is
 * exactly what the backend will see during a real outage.
 */
export function buildScenario(options: ScenarioOptions): SimulatedAction[] {
  const timing = options.timing ?? DEFAULT_TIMING;
  const spread = options.voltageSpreadV ?? 3;
  const rng = createRng(options.seed ?? 1);
  const actions: SimulatedAction[] = [];

  let elapsedSeconds = 0;
  let heartbeatSequence = 0;
  let telemetrySequence = 0;
  const startMs = options.startAt.getTime();

  for (const segment of options.segments) {
    const segmentEnd = elapsedSeconds + segment.durationSeconds;

    if (segment.kind === "online") {
      for (let t = elapsedSeconds; t < segmentEnd; t += timing.heartbeatIntervalSeconds) {
        const atMs = startMs + t * 1000;
        const sentAt = new Date(atMs).toISOString();
        actions.push({
          atMs,
          kind: "heartbeat",
          payload: {
            deviceId: options.deviceId,
            sequence: heartbeatSequence++,
            sentAt,
            firmwareVersion: options.firmwareVersion,
            uptimeSeconds: t,
          },
        });
      }

      for (let t = elapsedSeconds; t < segmentEnd; t += timing.telemetryIntervalSeconds) {
        const atMs = startMs + t * 1000;
        const voltage = Math.round((NOMINAL_VOLTAGE_V + (rng() * 2 - 1) * spread) * 10) / 10;
        actions.push({
          atMs,
          kind: "telemetry",
          payload: {
            deviceId: options.deviceId,
            sequence: telemetrySequence++,
            measuredAt: new Date(atMs).toISOString(),
            firmwareVersion: options.firmwareVersion,
            estimatedMainsVoltage: voltage,
            unit: "V",
            measurementMethod: "calibrated_rectified_dc",
            quality: classifyQuality(voltage),
          },
        });
      }
    }

    elapsedSeconds = segmentEnd;
  }

  return actions.sort((a, b) => a.atMs - b.atMs || (a.kind === b.kind ? 0 : a.kind === "heartbeat" ? -1 : 1));
}

/** Named scenarios used by the CLI and integration tests. */
export const SCENARIOS = {
  /** Steady operation for 10 minutes. */
  nominal: [{ kind: "online", durationSeconds: 600 }],
  /** Public power cut for 5 minutes, then restored. */
  "power-cut-restore": [
    { kind: "online", durationSeconds: 180 },
    { kind: "silent", durationSeconds: 300 },
    { kind: "online", durationSeconds: 180 },
  ],
  /**
   * Wi-Fi drops while power stays on. Indistinguishable from a power cut at the backend,
   * which is why restoration is reported as a CANDIDATE.
   */
  "wifi-drop": [
    { kind: "online", durationSeconds: 120 },
    { kind: "silent", durationSeconds: 150 },
    { kind: "online", durationSeconds: 120 },
  ],
} satisfies Record<string, readonly Segment[]>;

export type ScenarioName = keyof typeof SCENARIOS;
