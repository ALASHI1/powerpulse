import { z } from "zod";
import { HardwareModelSchema } from "./enums.js";
import { DeviceIdSchema, FirmwareVersionSchema } from "./ids.js";

/** Short, human-enterable claim code printed on the device label or shown in provisioning. */
export const CLAIM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/; // no 0/O/1/I to reduce transcription errors

/**
 * A signed-in user claims an unowned device using its claim code.
 * Claim codes are single-use and expire; the backend enforces both.
 */
export const ClaimDeviceRequestSchema = z
  .object({
    deviceId: DeviceIdSchema,
    claimCode: z.string().regex(CLAIM_CODE_PATTERN, "Invalid claim code"),
    displayName: z.string().trim().min(1).max(40),
  })
  .strict();
export type ClaimDeviceRequest = z.infer<typeof ClaimDeviceRequestSchema>;

/**
 * Sent by the device on first boot after provisioning, so the backend knows its
 * hardware model and firmware. Carries no secrets; authentication is handled separately.
 */
export const DeviceRegistrationSchema = z
  .object({
    deviceId: DeviceIdSchema,
    hardwareModel: HardwareModelSchema,
    firmwareVersion: FirmwareVersionSchema,
  })
  .strict();
export type DeviceRegistration = z.infer<typeof DeviceRegistrationSchema>;
