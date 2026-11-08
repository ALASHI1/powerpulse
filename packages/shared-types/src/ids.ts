import { z } from "zod";

/** Device identifiers look like PP-000001 (PP- followed by six digits). */
export const DEVICE_ID_PATTERN = /^PP-\d{6}$/;
export const DeviceIdSchema = z.string().regex(DEVICE_ID_PATTERN, "Expected a device id like PP-000001");

/** Semantic version string, e.g. 1.0.0 or 1.2.3-rc.1 */
export const FIRMWARE_VERSION_PATTERN = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
export const FirmwareVersionSchema = z.string().regex(FIRMWARE_VERSION_PATTERN, "Expected a semantic version");

export const IsoTimestampSchema = z.iso.datetime({ offset: true });

export const UserIdSchema = z.string().min(1).max(128);
