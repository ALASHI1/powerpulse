import type { DeviceEvent, Telemetry } from "@powerpulse/shared-types";
import type { DeviceRecord, DeviceRepository, TelemetryWriteResult } from "./repository.js";

/**
 * In-memory repository for tests and the local dev server.
 * Stores defensive copies so callers cannot mutate persisted state by accident.
 */
export class MemoryDeviceRepository implements DeviceRepository {
  private readonly devices = new Map<string, DeviceRecord>();
  private readonly telemetry = new Map<string, Map<number, Telemetry>>();
  private readonly events: DeviceEvent[] = [];

  async getDevice(deviceId: string): Promise<DeviceRecord | null> {
    const record = this.devices.get(deviceId);
    return record ? cloneRecord(record) : null;
  }

  async saveDevice(record: DeviceRecord): Promise<void> {
    this.devices.set(record.deviceId, cloneRecord(record));
  }

  async listDevicesByOwner(ownerId: string): Promise<DeviceRecord[]> {
    return [...this.devices.values()]
      .filter((device) => device.ownerId === ownerId)
      .map(cloneRecord);
  }

  async appendTelemetry(deviceId: string, telemetry: Telemetry): Promise<TelemetryWriteResult> {
    let bySequence = this.telemetry.get(deviceId);
    if (!bySequence) {
      bySequence = new Map();
      this.telemetry.set(deviceId, bySequence);
    }
    if (bySequence.has(telemetry.sequence)) {
      return "duplicate";
    }
    bySequence.set(telemetry.sequence, { ...telemetry });
    return "stored";
  }

  /** Test helper: all stored telemetry for a device, ordered by sequence. */
  async listTelemetry(deviceId: string): Promise<Telemetry[]> {
    const bySequence = this.telemetry.get(deviceId);
    if (!bySequence) return [];
    return [...bySequence.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, value]) => ({ ...value }));
  }

  async appendEvent(event: DeviceEvent): Promise<void> {
    this.events.push({ ...event });
  }

  async listEvents(deviceId: string): Promise<DeviceEvent[]> {
    return this.events.filter((event) => event.deviceId === deviceId).map((event) => ({ ...event }));
  }
}

function cloneRecord(record: DeviceRecord): DeviceRecord {
  return {
    ...record,
    lastSeenAt: record.lastSeenAt ? new Date(record.lastSeenAt) : null,
    claimExpiresAt: record.claimExpiresAt ? new Date(record.claimExpiresAt) : null,
    claimUsedAt: record.claimUsedAt ? new Date(record.claimUsedAt) : null,
    lastMeasurement: record.lastMeasurement
      ? { ...record.lastMeasurement, measuredAt: new Date(record.lastMeasurement.measuredAt) }
      : null,
  };
}
