import { z } from "zod";
import {
  ConnectivityStateSchema,
  DeviceEventKindSchema,
  HardwareModelSchema,
  MeasurementQualitySchema,
  PowerStateSchema,
} from "./enums.js";
import { DeviceIdSchema, FirmwareVersionSchema, IsoTimestampSchema, UserIdSchema } from "./ids.js";

/**
 * Device as returned to the mobile app and widgets.
 * Power state, connectivity, and measurement quality are deliberately separate fields.
 */
export const DeviceViewSchema = z.object({
  deviceId: DeviceIdSchema,
  name: z.string(),
  /** Null until the device has been claimed by a user. */
  ownerId: UserIdSchema.nullable(),
  hardwareModel: HardwareModelSchema,
  firmwareVersion: FirmwareVersionSchema.nullable(),
  powerState: PowerStateSchema,
  connectivityState: ConnectivityStateSchema,
  estimatedMainsVoltage: z.number().nullable(),
  measurementQuality: MeasurementQualitySchema.nullable(),
  lastMeasurementAt: IsoTimestampSchema.nullable(),
  lastSeenAt: IsoTimestampSchema.nullable(),
  /** Set by the backend so clients can label stale data without their own clock logic. */
  isStale: z.boolean(),
});
export type DeviceView = z.infer<typeof DeviceViewSchema>;

export const DeviceEventSchema = z.object({
  eventId: z.string().min(1),
  deviceId: DeviceIdSchema,
  kind: DeviceEventKindSchema,
  occurredAt: IsoTimestampSchema,
  /** Human-readable explanation of how the event was inferred. */
  detail: z.string(),
});
export type DeviceEvent = z.infer<typeof DeviceEventSchema>;
