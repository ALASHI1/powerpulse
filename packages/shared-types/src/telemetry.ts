import { z } from "zod";
import { DeviceIdSchema, FirmwareVersionSchema, IsoTimestampSchema } from "./ids.js";
import { MeasurementMethodSchema, MeasurementQualitySchema } from "./enums.js";

/** Plausible bounds for a mains estimate. Anything outside is rejected at the edge. */
export const MAINS_VOLTAGE_MIN_V = 0;
export const MAINS_VOLTAGE_MAX_V = 400;

/**
 * One voltage measurement from a device.
 * `sequence` is a per-boot-monotonic counter used for idempotent ingestion
 * (duplicate deliveries of the same sequence are ignored).
 */
export const TelemetrySchema = z
  .object({
    deviceId: DeviceIdSchema,
    sequence: z.int().nonnegative(),
    measuredAt: IsoTimestampSchema,
    firmwareVersion: FirmwareVersionSchema,
    estimatedMainsVoltage: z.number().min(MAINS_VOLTAGE_MIN_V).max(MAINS_VOLTAGE_MAX_V).nullable(),
    unit: z.literal("V"),
    measurementMethod: MeasurementMethodSchema,
    quality: MeasurementQualitySchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    const needsVoltage = value.quality === "estimated" || value.quality === "out_of_range";
    if (needsVoltage && value.estimatedMainsVoltage === null) {
      ctx.addIssue({
        code: "custom",
        path: ["estimatedMainsVoltage"],
        message: `quality "${value.quality}" requires a voltage value`,
      });
    }
    if (!needsVoltage && value.estimatedMainsVoltage !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["estimatedMainsVoltage"],
        message: `quality "${value.quality}" must not carry a voltage value`,
      });
    }
  });

export type Telemetry = z.infer<typeof TelemetrySchema>;
