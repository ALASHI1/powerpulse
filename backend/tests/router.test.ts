import { beforeEach, describe, expect, it } from "vitest";
import { FixedClock } from "../src/clock.js";
import { DeviceService } from "../src/device-service.js";
import { MemoryDeviceRepository } from "../src/memory-repository.js";
import { RecordingNotifier } from "../src/notifications.js";
import { handleRequest, type ApiRequest } from "../src/router.js";

const DEVICE = "PP-000001";
const START = new Date("2026-11-08T12:00:00Z");
const user = (userId: string) => ({ kind: "user" as const, userId });
const device = (deviceId: string) => ({ kind: "device" as const, deviceId });

let service: DeviceService;
let clock: FixedClock;

beforeEach(async () => {
  clock = new FixedClock(START);
  service = new DeviceService({ repository: new MemoryDeviceRepository(), notifier: new RecordingNotifier(), clock });
  await service.provisionDevice({ deviceId: DEVICE, claimCode: "PULSE234", expiresAt: new Date(START.getTime() + 86_400_000) });
});

const telemetryBody = {
  deviceId: DEVICE,
  sequence: 0,
  measuredAt: START.toISOString(),
  firmwareVersion: "1.0.0",
  estimatedMainsVoltage: 230,
  unit: "V",
  measurementMethod: "calibrated_rectified_dc",
  quality: "estimated",
};

function call(request: ApiRequest) {
  return handleRequest(service, request);
}

describe("authentication by route", () => {
  it("rejects anonymous calls to user routes", async () => {
    const res = await call({ method: "GET", path: "/v1/devices", principal: null });
    expect(res.status).toBe(401);
  });

  it("rejects a device credential on a user route", async () => {
    const res = await call({ method: "GET", path: "/v1/devices", principal: device(DEVICE) });
    expect(res.status).toBe(401);
  });

  it("rejects a user credential on a device route", async () => {
    const res = await call({
      method: "POST",
      path: `/v1/devices/${DEVICE}/telemetry`,
      principal: user("alice"),
      body: telemetryBody,
    });
    expect(res.status).toBe(401);
  });

  it("rejects device A's credential posting to device B's path", async () => {
    const res = await call({
      method: "POST",
      path: "/v1/devices/PP-000002/telemetry",
      principal: device(DEVICE),
      body: { ...telemetryBody, deviceId: "PP-000002" },
    });
    expect(res.status).toBe(403);
  });
});

describe("validation", () => {
  it("returns 400 with issues for a malformed telemetry body", async () => {
    const res = await call({
      method: "POST",
      path: `/v1/devices/${DEVICE}/telemetry`,
      principal: device(DEVICE),
      body: { ...telemetryBody, estimatedMainsVoltage: 9999 },
    });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: "VALIDATION_FAILED" } });
  });

  it("returns 400 when the path device id does not match the payload", async () => {
    const res = await call({
      method: "POST",
      path: `/v1/devices/${DEVICE}/heartbeat`,
      principal: device(DEVICE),
      body: { deviceId: "PP-000002", sequence: 0, sentAt: START.toISOString(), firmwareVersion: "1.0.0", uptimeSeconds: 0 },
    });
    expect(res.status).toBe(400);
  });

  it("treats a non-JSON body (undefined) as a validation failure, not a crash", async () => {
    const res = await call({ method: "POST", path: `/v1/devices/${DEVICE}/telemetry`, principal: device(DEVICE), body: undefined });
    expect(res.status).toBe(400);
  });
});

describe("routing", () => {
  it("returns 404 for unknown routes and malformed device ids", async () => {
    expect((await call({ method: "GET", path: "/v1/nope", principal: user("a") })).status).toBe(404);
    expect((await call({ method: "GET", path: "/v1/devices/not-a-device", principal: user("a") })).status).toBe(404);
  });

  it("accepts a trailing slash", async () => {
    const res = await call({ method: "GET", path: "/v1/devices/", principal: user("alice") });
    expect(res.status).toBe(200);
  });
});

describe("error responses", () => {
  it("does not leak internal error details", async () => {
    const brokenService = {
      listDevicesForUser: async () => {
        throw new Error("database password is hunter2");
      },
    } as unknown as DeviceService;
    const res = await handleRequest(brokenService, { method: "GET", path: "/v1/devices", principal: user("alice") });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("hunter2");
  });
});
