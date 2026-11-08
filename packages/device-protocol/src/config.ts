/**
 * Timing defaults shared by firmware documentation, backend, simulator, and tests.
 *
 * These are PROVISIONAL starting values from the product spec, not validated requirements.
 * Change them here (and in firmware config) rather than scattering literals.
 */
export const PROTOCOL_VERSION = 1;

export interface TimingConfig {
  /** Device sends a heartbeat this often. */
  readonly heartbeatIntervalSeconds: number;
  /** Device uploads a voltage measurement this often. */
  readonly telemetryIntervalSeconds: number;
  /** No heartbeat for longer than this => connectivity OFFLINE. */
  readonly offlineThresholdSeconds: number;
  /** Last measurement older than this => reading shown as stale. */
  readonly staleReadingSeconds: number;
}

export const DEFAULT_TIMING: TimingConfig = {
  heartbeatIntervalSeconds: 30,
  telemetryIntervalSeconds: 30,
  offlineThresholdSeconds: 90,
  staleReadingSeconds: 300,
};
