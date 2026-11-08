import { beforeEach, describe, expect, it } from "vitest";
import type { Telemetry, Heartbeat } from "@powerpulse/shared-types";
import { ApiError } from "../src/errors.js";
import { FixedClock } from "../src/clock.js";
import { DeviceService, MAX_FUTURE_SKEW_MS } from "../src/device-service.js";
import { MemoryDeviceRepository } from "../src/memory-repository.js";
import { RecordingNotifier } from "../src/notifications.js";

const DEVICE = "PP-000001";
const CLAIM = "PULSE234";
const START = new Date("2026-11-08T12:00:00Z");

let clock: FixedClock;
let repo: MemoryDeviceRepository;
let notifier: RecordingNotifier;
let service: DeviceService;

beforeEach(async () => {
  clock = new FixedClock(START);
  repo = new MemoryDeviceRepository();
  notifier = new RecordingNotifier();
  service = new DeviceService({ repository: repo, notifier, clock });
  await service.provisionDevice({ deviceId: DEVICE, claimCode: CLAIM, expiresAt: new Date(START.getTime() + 86_400_000) });
});

function heartbeat(sequence: number, overrides: Partial<Heartbeat> = {}): Heartbeat {
  return {
    deviceId: DEVICE,
    sequence,
    sentAt: clock.now().toISOString(),
    firmwareVersion: "1.0.0",
    uptimeSeconds: sequence * 30,
    ...overrides,
  };
}

function telemetry(sequence: number, overrides: Partial<Telemetry> = {}): Telemetry {
  return {
    deviceId: DEVICE,
    sequence,
    measuredAt: clock.now().toISOString(),
    firmwareVersion: "1.0.0",
    estimatedMainsVoltage: 230.5,
    unit: "V",
    measurementMethod: "calibrated_rectified_dc",
    quality: "estimated",
    ...overrides,
  };
}

async function claimForAlice(): Promise<void> {
  await service.claimDevice("alice", { deviceId: DEVICE, claimCode: CLAIM, displayName: "Home Power" });
}

async function expectApiError(promise: Promise<unknown>, code: ApiError["code"]): Promise<void> {
  await expect(promise).rejects.toMatchObject({ code });
}

describe("claiming", () => {
  it("lets a user claim an unowned device with the correct code", async () => {
    const view = await service.claimDevice("alice", { deviceId: DEVICE, claimCode: CLAIM, displayName: "Home Power" });
    expect(view).toMatchObject({ deviceId: DEVICE, ownerId: "alice", name: "Home Power", powerState: "UNKNOWN" });
  });

  it("rejects a wrong code with the same error as an unknown device (no enumeration)", async () => {
    await expectApiError(
      service.claimDevice("mallory", { deviceId: DEVICE, claimCode: "WRONGCOD", displayName: "x" }),
      "CLAIM_INVALID",
    );
    await expectApiError(
      service.claimDevice("mallory", { deviceId: "PP-999999", claimCode: CLAIM, displayName: "x" }),
      "CLAIM_INVALID",
    );
  });

  it("rejects an expired claim code", async () => {
    clock.advanceSeconds(86_400 + 1);
    await expectApiError(
      service.claimDevice("alice", { deviceId: DEVICE, claimCode: CLAIM, displayName: "x" }),
      "CLAIM_EXPIRED",
    );
  });

  it("prevents a second user from claiming an already-owned device", async () => {
    await claimForAlice();
    await expectApiError(
      service.claimDevice("mallory", { deviceId: DEVICE, claimCode: CLAIM, displayName: "x" }),
      "DEVICE_ALREADY_CLAIMED",
    );
  });

  it("never stores the plaintext claim code", async () => {
    const stored = await repo.getDevice(DEVICE);
    expect(JSON.stringify(stored)).not.toContain(CLAIM);
    expect(stored?.claimCodeHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("device authentication and ownership", () => {
  it("rejects a heartbeat whose body names a different device than the credential", async () => {
    await expectApiError(
      service.ingestHeartbeat("PP-000002", heartbeat(0, { deviceId: DEVICE })),
      "FORBIDDEN",
    );
  });

  it("rejects telemetry from an unregistered device", async () => {
    await expectApiError(
      service.ingestTelemetry("PP-000777", telemetry(0, { deviceId: "PP-000777" })),
      "NOT_FOUND",
    );
  });

  it("hides foreign devices from other users", async () => {
    await claimForAlice();
    await expectApiError(service.getDeviceForUser("mallory", DEVICE), "NOT_FOUND");
    await expect(service.getDeviceForUser("alice", DEVICE)).resolves.toMatchObject({ deviceId: DEVICE });
  });
});

describe("telemetry ingestion", () => {
  it("stores a reading and exposes it on the device view", async () => {
    await claimForAlice();
    const result = await service.ingestTelemetry(DEVICE, telemetry(0));
    expect(result).toMatchObject({ accepted: true });
    const view = await service.getDeviceForUser("alice", DEVICE);
    expect(view).toMatchObject({
      estimatedMainsVoltage: 230.5,
      measurementQuality: "estimated",
      connectivityState: "ONLINE",
      powerState: "POWER_AVAILABLE",
      isStale: false,
    });
  });

  it("ignores a duplicate delivery of the same sequence", async () => {
    await service.ingestTelemetry(DEVICE, telemetry(5));
    const again = await service.ingestTelemetry(DEVICE, telemetry(5, { estimatedMainsVoltage: 99.0, quality: "estimated" }));
    expect(again).toMatchObject({ accepted: false, reason: "duplicate" });
    expect(await repo.listTelemetry(DEVICE)).toHaveLength(1);
  });

  it("does not let an older buffered reading overwrite the newest measurement", async () => {
    await claimForAlice();
    const newer = new Date(START.getTime()).toISOString();
    const older = new Date(START.getTime() - 600_000).toISOString();
    await service.ingestTelemetry(DEVICE, telemetry(10, { measuredAt: newer, estimatedMainsVoltage: 228 }));
    await service.ingestTelemetry(DEVICE, telemetry(3, { measuredAt: older, estimatedMainsVoltage: 150, quality: "out_of_range" }));
    const view = await service.getDeviceForUser("alice", DEVICE);
    expect(view.estimatedMainsVoltage).toBe(228);
  });

  it("rejects a measurement timestamped too far in the future", async () => {
    const tooFar = new Date(clock.now().getTime() + MAX_FUTURE_SKEW_MS + 60_000).toISOString();
    await expect(service.ingestTelemetry(DEVICE, telemetry(0, { measuredAt: tooFar }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("marks the reading stale once it ages past the threshold, while the device stays online", async () => {
    await claimForAlice();
    await service.ingestTelemetry(DEVICE, telemetry(0));

    // Heartbeats every 60 s keep the device ONLINE while the last measurement ages.
    for (let seq = 0; seq < 6; seq += 1) {
      clock.advanceSeconds(60);
      await service.ingestHeartbeat(DEVICE, heartbeat(seq));
    }

    const view = await service.getDeviceForUser("alice", DEVICE);
    expect(view.connectivityState).toBe("ONLINE");
    expect(view.isStale).toBe(true);
    expect(view.estimatedMainsVoltage).toBe(230.5);
  });
});

describe("heartbeats and restoration candidates", () => {
  it("ignores replayed or out-of-order heartbeats", async () => {
    await service.ingestHeartbeat(DEVICE, heartbeat(4));
    const replay = await service.ingestHeartbeat(DEVICE, heartbeat(4));
    const older = await service.ingestHeartbeat(DEVICE, heartbeat(2));
    expect(replay).toMatchObject({ accepted: false, reason: "duplicate" });
    expect(older).toMatchObject({ accepted: false, reason: "duplicate" });
  });

  it("emits no notification for steady heartbeats", async () => {
    await service.ingestHeartbeat(DEVICE, heartbeat(0));
    for (let seq = 1; seq <= 5; seq += 1) {
      clock.advanceSeconds(30);
      await service.ingestHeartbeat(DEVICE, heartbeat(seq));
    }
    expect(notifier.sent.map((e) => e.kind)).toEqual(["DEVICE_ONLINE"]);
  });

  it("sends one restoration candidate after a silent gap, and does not repeat it for later heartbeats", async () => {
    await service.ingestHeartbeat(DEVICE, heartbeat(0));
    clock.advanceSeconds(300); // power cut or Wi-Fi drop: indistinguishable here
    await service.ingestHeartbeat(DEVICE, heartbeat(1));
    clock.advanceSeconds(30);
    await service.ingestHeartbeat(DEVICE, heartbeat(2));

    const candidates = notifier.sent.filter((e) => e.kind === "POWER_RESTORATION_CANDIDATE");
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.detail).toMatch(/cannot be excluded/);
  });

  it("records a firmware change once, not on every heartbeat", async () => {
    await service.ingestHeartbeat(DEVICE, heartbeat(0, { firmwareVersion: "1.0.0" }));
    clock.advanceSeconds(30);
    await service.ingestHeartbeat(DEVICE, heartbeat(1, { firmwareVersion: "1.1.0" }));
    clock.advanceSeconds(30);
    await service.ingestHeartbeat(DEVICE, heartbeat(2, { firmwareVersion: "1.1.0" }));

    const changes = (await repo.listEvents(DEVICE)).filter((e) => e.kind === "FIRMWARE_CHANGED");
    expect(changes).toHaveLength(1);
  });

  it("deduplicates notifications by event id at the notifier", async () => {
    const event = {
      eventId: "dup-1",
      deviceId: DEVICE,
      kind: "POWER_RESTORATION_CANDIDATE" as const,
      occurredAt: START.toISOString(),
      detail: "x",
    };
    expect(await notifier.notify(event)).toBe("sent");
    expect(await notifier.notify(event)).toBe("duplicate");
    expect(notifier.sent).toHaveLength(1);
  });
});
