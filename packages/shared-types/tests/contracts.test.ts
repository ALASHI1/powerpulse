import { describe, expect, it } from "vitest";
import { ClaimDeviceRequestSchema, HeartbeatSchema, TelemetrySchema } from "../src/index.js";

const baseTelemetry = {
  deviceId: "PP-000001",
  sequence: 0,
  measuredAt: "2026-11-08T12:00:00Z",
  firmwareVersion: "1.0.0",
  estimatedMainsVoltage: 231.4,
  unit: "V",
  measurementMethod: "calibrated_rectified_dc",
  quality: "estimated",
} as const;

describe("TelemetrySchema", () => {
  it("accepts a valid estimated reading", () => {
    expect(TelemetrySchema.safeParse(baseTelemetry).success).toBe(true);
  });

  it("rejects an estimated reading with no voltage", () => {
    const result = TelemetrySchema.safeParse({ ...baseTelemetry, estimatedMainsVoltage: null });
    expect(result.success).toBe(false);
  });

  it("rejects a no_reading sample that carries a voltage", () => {
    const result = TelemetrySchema.safeParse({ ...baseTelemetry, quality: "no_reading" });
    expect(result.success).toBe(false);
  });

  it("accepts a no_reading sample with null voltage", () => {
    const result = TelemetrySchema.safeParse({
      ...baseTelemetry,
      quality: "no_reading",
      estimatedMainsVoltage: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects implausible voltages at the edge", () => {
    expect(TelemetrySchema.safeParse({ ...baseTelemetry, estimatedMainsVoltage: 999 }).success).toBe(false);
    expect(TelemetrySchema.safeParse({ ...baseTelemetry, estimatedMainsVoltage: -1 }).success).toBe(false);
  });

  it("rejects unknown fields (strict contract)", () => {
    expect(TelemetrySchema.safeParse({ ...baseTelemetry, rogueField: true }).success).toBe(false);
  });

  it("rejects malformed device ids and units", () => {
    expect(TelemetrySchema.safeParse({ ...baseTelemetry, deviceId: "pp-1" }).success).toBe(false);
    expect(TelemetrySchema.safeParse({ ...baseTelemetry, unit: "kV" }).success).toBe(false);
  });

  it("rejects timestamps without an offset", () => {
    expect(TelemetrySchema.safeParse({ ...baseTelemetry, measuredAt: "2026-11-08T12:00:00" }).success).toBe(false);
  });
});

describe("HeartbeatSchema", () => {
  const heartbeat = {
    deviceId: "PP-000001",
    sequence: 4,
    sentAt: "2026-11-08T12:00:00Z",
    firmwareVersion: "1.0.0",
    uptimeSeconds: 120,
  };

  it("accepts a minimal heartbeat", () => {
    expect(HeartbeatSchema.safeParse(heartbeat).success).toBe(true);
  });

  it("rejects an out-of-range RSSI", () => {
    expect(HeartbeatSchema.safeParse({ ...heartbeat, wifiRssiDbm: 5 }).success).toBe(false);
  });
});

describe("ClaimDeviceRequestSchema", () => {
  const claim = { deviceId: "PP-000001", claimCode: "PULSE234", displayName: "Home Power" };

  it("accepts a well-formed claim", () => {
    expect(ClaimDeviceRequestSchema.safeParse(claim).success).toBe(true);
  });

  it("rejects claim codes containing ambiguous characters", () => {
    expect(ClaimDeviceRequestSchema.safeParse({ ...claim, claimCode: "PULSE0I1" }).success).toBe(false);
  });

  it("rejects blank display names", () => {
    expect(ClaimDeviceRequestSchema.safeParse({ ...claim, displayName: "   " }).success).toBe(false);
  });
});
