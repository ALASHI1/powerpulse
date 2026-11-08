import { z } from "zod";
import { DeviceIdSchema, FirmwareVersionSchema, IsoTimestampSchema } from "./ids.js";

/**
 * Periodic liveness signal. Heartbeats are the ONLY evidence that the device is
 * powered and connected; their absence is treated as "unknown", not "outage".
 */
export const HeartbeatSchema = z
  .object({
    deviceId: DeviceIdSchema,
    sequence: z.int().nonnegative(),
    sentAt: IsoTimestampSchema,
    firmwareVersion: FirmwareVersionSchema,
    uptimeSeconds: z.int().nonnegative(),
    wifiRssiDbm: z.int().min(-120).max(0).optional(),
    freeHeapBytes: z.int().nonnegative().optional(),
  })
  .strict();

export type Heartbeat = z.infer<typeof HeartbeatSchema>;
