import { scryptSync, timingSafeEqual } from "node:crypto";
import {
  deriveDeviceStatus,
  DEFAULT_TIMING,
  evaluateHeartbeatTransition,
  type TimingConfig,
} from "@powerpulse/device-protocol";
import {
  DeviceViewSchema,
  type ClaimDeviceRequest,
  type DeviceEvent,
  type DeviceView,
  type Heartbeat,
  type Telemetry,
} from "@powerpulse/shared-types";
import type { Clock } from "./clock.js";
import { ApiError } from "./errors.js";
import type { Notifier } from "./notifications.js";
import type { DeviceRecord, DeviceRepository } from "./repository.js";

/** Telemetry timestamps further than this in the future are rejected (clock-skew guard). */
export const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

export interface DeviceServiceDeps {
  readonly repository: DeviceRepository;
  readonly notifier: Notifier;
  readonly clock: Clock;
  readonly timing?: TimingConfig;
}

export interface ProvisionInput {
  readonly deviceId: string;
  /** Plaintext claim code, shown once on the device label or provisioning sheet. */
  readonly claimCode: string;
  readonly expiresAt: Date;
}

export interface IngestResult {
  readonly accepted: boolean;
  readonly reason?: "duplicate";
  readonly events: DeviceEvent[];
}

/**
 * Core device rules. Transport-agnostic: the HTTP layer authenticates the caller and
 * passes the authenticated device id in; this service never trusts ids from the body alone.
 */
export class DeviceService {
  private readonly repo: DeviceRepository;
  private readonly notifier: Notifier;
  private readonly clock: Clock;
  private readonly timing: TimingConfig;

  constructor(deps: DeviceServiceDeps) {
    this.repo = deps.repository;
    this.notifier = deps.notifier;
    this.clock = deps.clock;
    this.timing = deps.timing ?? DEFAULT_TIMING;
  }

  /** Factory/admin step: registers an unowned device with a single-use claim code. */
  async provisionDevice(input: ProvisionInput): Promise<void> {
    const existing = await this.repo.getDevice(input.deviceId);
    if (existing) {
      throw new ApiError("DEVICE_ALREADY_CLAIMED", "Device is already provisioned.");
    }
    await this.repo.saveDevice({
      deviceId: input.deviceId,
      name: input.deviceId,
      ownerId: null,
      hardwareModel: "ESP32-S3",
      firmwareVersion: null,
      lastSeenAt: null,
      lastHeartbeatSequence: null,
      lastMeasurement: null,
      claimCodeHash: hashClaim(input.deviceId, input.claimCode),
      claimExpiresAt: input.expiresAt,
      claimUsedAt: null,
    });
  }

  /** User step: claims an unowned device. Wrong and unknown devices return the same error. */
  async claimDevice(userId: string, request: ClaimDeviceRequest): Promise<DeviceView> {
    const record = await this.repo.getDevice(request.deviceId);
    if (!record || record.claimCodeHash === null) {
      if (record?.ownerId) {
        throw new ApiError("DEVICE_ALREADY_CLAIMED", "This device already has an owner.");
      }
      throw new ApiError("CLAIM_INVALID", "Claim code is not valid for this device.");
    }

    if (!claimMatches(request.deviceId, request.claimCode, record.claimCodeHash)) {
      throw new ApiError("CLAIM_INVALID", "Claim code is not valid for this device.");
    }
    if (record.claimUsedAt !== null || record.ownerId !== null) {
      throw new ApiError("CLAIM_ALREADY_USED", "This claim code has already been used.");
    }

    const now = this.clock.now();
    if (record.claimExpiresAt !== null && now.getTime() > record.claimExpiresAt.getTime()) {
      throw new ApiError("CLAIM_EXPIRED", "This claim code has expired. Ask for a new one.");
    }

    const claimed: DeviceRecord = {
      ...record,
      ownerId: userId,
      name: request.displayName,
      claimCodeHash: null,
      claimUsedAt: now,
    };
    await this.repo.saveDevice(claimed);
    return this.toView(claimed, now);
  }

  /**
   * Heartbeat from an authenticated device. `authenticatedDeviceId` must come from the
   * transport's device credential, never from the request body.
   */
  async ingestHeartbeat(authenticatedDeviceId: string, heartbeat: Heartbeat): Promise<IngestResult> {
    this.assertSameDevice(authenticatedDeviceId, heartbeat.deviceId);
    const record = await this.requireRegistered(heartbeat.deviceId);

    if (record.lastHeartbeatSequence !== null && heartbeat.sequence <= record.lastHeartbeatSequence) {
      return { accepted: false, reason: "duplicate", events: [] };
    }

    const events = await this.markSeen(record.deviceId, heartbeat.firmwareVersion, () => ({
      lastHeartbeatSequence: heartbeat.sequence,
    }));
    return { accepted: true, events };
  }

  /** Voltage measurement from an authenticated device. Idempotent on (deviceId, sequence). */
  async ingestTelemetry(authenticatedDeviceId: string, telemetry: Telemetry): Promise<IngestResult> {
    this.assertSameDevice(authenticatedDeviceId, telemetry.deviceId);
    await this.requireRegistered(telemetry.deviceId);

    const now = this.clock.now();
    if (new Date(telemetry.measuredAt).getTime() > now.getTime() + MAX_FUTURE_SKEW_MS) {
      throw new ApiError("VALIDATION_FAILED", "measuredAt is too far in the future.");
    }

    const write = await this.repo.appendTelemetry(telemetry.deviceId, telemetry);
    if (write === "duplicate") {
      return { accepted: false, reason: "duplicate", events: [] };
    }

    const measuredAt = new Date(telemetry.measuredAt);
    const events = await this.markSeen(telemetry.deviceId, telemetry.firmwareVersion, (current) => {
      // Keep the newest measurement by measuredAt; buffered older readings must not overwrite it.
      const isNewest =
        current.lastMeasurement === null || measuredAt.getTime() >= current.lastMeasurement.measuredAt.getTime();
      return isNewest
        ? {
            lastMeasurement: {
              measuredAt,
              estimatedMainsVoltage: telemetry.estimatedMainsVoltage,
              quality: telemetry.quality,
            },
          }
        : {};
    });
    return { accepted: true, events };
  }

  /** Returns a device the user owns. Foreign or unknown devices both yield NOT_FOUND. */
  async getDeviceForUser(userId: string, deviceId: string): Promise<DeviceView> {
    const record = await this.repo.getDevice(deviceId);
    if (!record || record.ownerId !== userId) {
      throw new ApiError("NOT_FOUND", "Device not found.");
    }
    return this.toView(record, this.clock.now());
  }

  async listDevicesForUser(userId: string): Promise<DeviceView[]> {
    const now = this.clock.now();
    const records = await this.repo.listDevicesByOwner(userId);
    return records.map((record) => this.toView(record, now));
  }

  /** Read-only event history for an owned device. */
  async listEventsForUser(userId: string, deviceId: string): Promise<DeviceEvent[]> {
    await this.getDeviceForUser(userId, deviceId);
    return this.repo.listEvents(deviceId);
  }

  /**
   * Any authenticated device message proves the device is reachable. This updates last-seen and
   * firmware in ONE write, derives connectivity transitions from the previous last-seen time,
   * records and notifies events, and applies `patch` to the freshly read record.
   */
  private async markSeen(
    deviceId: string,
    firmwareVersion: string,
    patch: (current: DeviceRecord) => Partial<DeviceRecord>,
  ): Promise<DeviceEvent[]> {
    const current = await this.requireRegistered(deviceId);
    const now = this.clock.now();
    const stamp = now.toISOString();

    const previous = deriveDeviceStatus({ lastSeenAt: current.lastSeenAt, lastMeasurement: null }, now, this.timing);
    const transitions = evaluateHeartbeatTransition(
      {
        previousConnectivity: previous.connectivityState,
        previousLastSeenAt: current.lastSeenAt,
        receivedAt: now,
      },
      this.timing,
    );

    const events: DeviceEvent[] = transitions.map((transition) => ({
      eventId: `${deviceId}:${transition.kind}:${stamp}`,
      deviceId,
      kind: transition.kind,
      occurredAt: stamp,
      detail: transition.detail,
    }));

    // A null previous version means first contact, which is not a firmware change.
    if (current.firmwareVersion !== null && current.firmwareVersion !== firmwareVersion) {
      events.push({
        eventId: `${deviceId}:FIRMWARE_CHANGED:${stamp}`,
        deviceId,
        kind: "FIRMWARE_CHANGED",
        occurredAt: stamp,
        detail: `Firmware changed from ${current.firmwareVersion} to ${firmwareVersion}.`,
      });
    }

    await this.repo.saveDevice({
      ...current,
      ...patch(current),
      lastSeenAt: now,
      firmwareVersion,
    });

    for (const event of events) {
      await this.repo.appendEvent(event);
      await this.notifier.notify(event);
    }
    return events;
  }

  private toView(record: DeviceRecord, now: Date): DeviceView {
    const status = deriveDeviceStatus(
      {
        lastSeenAt: record.lastSeenAt,
        lastMeasurement: record.lastMeasurement
          ? {
              measuredAt: record.lastMeasurement.measuredAt,
              estimatedMainsVoltage: record.lastMeasurement.estimatedMainsVoltage,
              quality: record.lastMeasurement.quality,
            }
          : null,
      },
      now,
      this.timing,
    );

    const view: DeviceView = {
      deviceId: record.deviceId,
      name: record.name,
      ownerId: record.ownerId,
      hardwareModel: record.hardwareModel,
      firmwareVersion: record.firmwareVersion,
      powerState: status.powerState,
      connectivityState: status.connectivityState,
      estimatedMainsVoltage: record.lastMeasurement?.estimatedMainsVoltage ?? null,
      measurementQuality: record.lastMeasurement?.quality ?? null,
      lastMeasurementAt: record.lastMeasurement?.measuredAt.toISOString() ?? null,
      lastSeenAt: record.lastSeenAt?.toISOString() ?? null,
      isStale: status.isStale,
    };
    return DeviceViewSchema.parse(view);
  }

  private async requireRegistered(deviceId: string): Promise<DeviceRecord> {
    const record = await this.repo.getDevice(deviceId);
    if (!record) {
      throw new ApiError("NOT_FOUND", "Device is not registered.");
    }
    return record;
  }

  private assertSameDevice(authenticatedDeviceId: string, bodyDeviceId: string): void {
    if (authenticatedDeviceId !== bodyDeviceId) {
      throw new ApiError("FORBIDDEN", "Device credentials do not match the payload device id.");
    }
  }
}

/**
 * Claim codes have only ~40 bits of entropy, so a fast hash (SHA-256) would be brute-forceable
 * from a leaked database. scrypt makes each guess expensive. Salt is the device id.
 * TODO: add a server-side pepper (Secret Manager) and per-device attempt limiting.
 */
const SCRYPT_KEY_LENGTH = 32;
const SCRYPT_OPTIONS = { N: 2 ** 14, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

export function hashClaim(deviceId: string, claimCode: string): string {
  return scryptSync(claimCode, deviceId, SCRYPT_KEY_LENGTH, SCRYPT_OPTIONS).toString("hex");
}

function claimMatches(deviceId: string, claimCode: string, storedHash: string): boolean {
  const candidate = Buffer.from(hashClaim(deviceId, claimCode), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
