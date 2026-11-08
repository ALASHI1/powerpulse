import type { MeasurementQuality, Telemetry } from "@powerpulse/shared-types";
import type { DeviceEvent } from "@powerpulse/shared-types";

/** Server-side device record. Never returned to clients as-is. */
export interface DeviceRecord {
  readonly deviceId: string;
  name: string;
  ownerId: string | null;
  hardwareModel: "ESP32-S3";
  firmwareVersion: string | null;
  lastSeenAt: Date | null;
  lastHeartbeatSequence: number | null;
  /** Latest accepted measurement by measuredAt (not by arrival order). */
  lastMeasurement: {
    measuredAt: Date;
    estimatedMainsVoltage: number | null;
    quality: MeasurementQuality;
  } | null;
  /** SHA-256 of "<deviceId>:<claimCode>". The plaintext claim code is never stored. */
  claimCodeHash: string | null;
  claimExpiresAt: Date | null;
  claimUsedAt: Date | null;
}

export type TelemetryWriteResult = "stored" | "duplicate";

/**
 * Persistence boundary. The Firestore implementation must keep telemetry idempotent by
 * using a deterministic document id derived from (deviceId, sequence).
 */
export interface DeviceRepository {
  getDevice(deviceId: string): Promise<DeviceRecord | null>;
  saveDevice(record: DeviceRecord): Promise<void>;
  listDevicesByOwner(ownerId: string): Promise<DeviceRecord[]>;
  /** Stores a telemetry point once per (deviceId, sequence). */
  appendTelemetry(deviceId: string, telemetry: Telemetry): Promise<TelemetryWriteResult>;
  appendEvent(event: DeviceEvent): Promise<void>;
  listEvents(deviceId: string): Promise<DeviceEvent[]>;
}
