import { z } from "zod";

/**
 * Public electricity state, as far as PowerPulse can tell.
 * POWER_AVAILABLE is only asserted while the device is actively reporting.
 * A silent device is UNKNOWN, never "power off" (there is no backup battery to say so).
 */
export const PowerStateValues = ["POWER_AVAILABLE", "DEVICE_OFFLINE", "UNKNOWN"] as const;
export const PowerStateSchema = z.enum(PowerStateValues);
export type PowerState = z.infer<typeof PowerStateSchema>;

/** Whether the backend has recently heard from the device. Independent of power state. */
export const ConnectivityStateValues = ["ONLINE", "OFFLINE", "NEVER_SEEN"] as const;
export const ConnectivityStateSchema = z.enum(ConnectivityStateValues);
export type ConnectivityState = z.infer<typeof ConnectivityStateSchema>;

/**
 * Trustworthiness of a voltage reading.
 * "estimated" = passed firmware validation against the calibrated model.
 * The reading is never described as true-RMS or laboratory-grade.
 */
export const MeasurementQualityValues = [
  "estimated",
  "out_of_range",
  "saturated",
  "invalid",
  "no_reading",
] as const;
export const MeasurementQualitySchema = z.enum(MeasurementQualityValues);
export type MeasurementQuality = z.infer<typeof MeasurementQualitySchema>;

/** How the firmware derived the estimate. Extend, never repurpose, existing values. */
export const MeasurementMethodValues = ["calibrated_rectified_dc"] as const;
export const MeasurementMethodSchema = z.enum(MeasurementMethodValues);
export type MeasurementMethod = z.infer<typeof MeasurementMethodSchema>;

export const HardwareModelValues = ["ESP32-S3"] as const;
export const HardwareModelSchema = z.enum(HardwareModelValues);
export type HardwareModel = z.infer<typeof HardwareModelSchema>;

/**
 * Backend-derived events that feed notifications and history.
 * POWER_RESTORATION_CANDIDATE is deliberately not named "POWER_RESTORED":
 * a reconnect after a silent gap is evidence, not proof, of a restoration.
 */
export const DeviceEventKindValues = [
  "DEVICE_ONLINE",
  "DEVICE_OFFLINE",
  "POWER_RESTORATION_CANDIDATE",
  "FIRMWARE_CHANGED",
] as const;
export const DeviceEventKindSchema = z.enum(DeviceEventKindValues);
export type DeviceEventKind = z.infer<typeof DeviceEventKindSchema>;
