import {
  ClaimDeviceRequestSchema,
  DEVICE_ID_PATTERN,
  HeartbeatSchema,
  TelemetrySchema,
} from "@powerpulse/shared-types";
import type { z } from "zod";
import { ApiError } from "./errors.js";
import type { DeviceService } from "./device-service.js";

/**
 * Who is calling. The transport layer (Cloud Functions, dev server) must establish this
 * from verified credentials. The router never derives identity from the request body.
 */
export type Principal = { kind: "user"; userId: string } | { kind: "device"; deviceId: string };

export interface ApiRequest {
  readonly method: string;
  /** Path without query string, e.g. /v1/devices/PP-000001/telemetry */
  readonly path: string;
  readonly principal: Principal | null;
  readonly body?: unknown;
}

export interface ApiResponse {
  readonly status: number;
  readonly body: unknown;
}

export const API_VERSION_PREFIX = "/v1";

/** Maps an API request onto DeviceService calls. Errors are converted to structured responses. */
export async function handleRequest(service: DeviceService, request: ApiRequest): Promise<ApiResponse> {
  try {
    return await route(service, request);
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        status: error.status,
        body: { error: { code: error.code, message: error.message, details: error.details } },
      };
    }
    // Never leak internals to clients.
    return { status: 500, body: { error: { code: "INTERNAL", message: "Unexpected server error." } } };
  }
}

async function route(service: DeviceService, request: ApiRequest): Promise<ApiResponse> {
  const path = request.path.replace(/\/+$/, "");
  const segments = path.startsWith(API_VERSION_PREFIX + "/")
    ? path.slice(API_VERSION_PREFIX.length + 1).split("/")
    : [];

  if (segments[0] !== "devices") {
    throw new ApiError("ROUTE_NOT_FOUND", "No such route.");
  }

  // POST /v1/devices/claim
  if (request.method === "POST" && segments.length === 2 && segments[1] === "claim") {
    const user = requireUser(request.principal);
    const body = parseBody(ClaimDeviceRequestSchema, request.body);
    const device = await service.claimDevice(user, body);
    return { status: 201, body: { device } };
  }

  // GET /v1/devices
  if (request.method === "GET" && segments.length === 1) {
    const user = requireUser(request.principal);
    const devices = await service.listDevicesForUser(user);
    return { status: 200, body: { devices } };
  }

  const deviceId = segments[1];
  if (deviceId === undefined || !DEVICE_ID_PATTERN.test(deviceId)) {
    throw new ApiError("ROUTE_NOT_FOUND", "No such route.");
  }

  // GET /v1/devices/{id}
  if (request.method === "GET" && segments.length === 2) {
    const user = requireUser(request.principal);
    const device = await service.getDeviceForUser(user, deviceId);
    return { status: 200, body: { device } };
  }

  // GET /v1/devices/{id}/events
  if (request.method === "GET" && segments.length === 3 && segments[2] === "events") {
    const user = requireUser(request.principal);
    const events = await service.listEventsForUser(user, deviceId);
    return { status: 200, body: { events } };
  }

  // POST /v1/devices/{id}/heartbeat
  if (request.method === "POST" && segments.length === 3 && segments[2] === "heartbeat") {
    const authenticatedDevice = requireDevice(request.principal, deviceId);
    const body = parseBody(HeartbeatSchema, request.body);
    if (body.deviceId !== deviceId) {
      throw new ApiError("VALIDATION_FAILED", "Path device id does not match payload.");
    }
    const result = await service.ingestHeartbeat(authenticatedDevice, body);
    return { status: result.accepted ? 202 : 200, body: result };
  }

  // POST /v1/devices/{id}/telemetry
  if (request.method === "POST" && segments.length === 3 && segments[2] === "telemetry") {
    const authenticatedDevice = requireDevice(request.principal, deviceId);
    const body = parseBody(TelemetrySchema, request.body);
    if (body.deviceId !== deviceId) {
      throw new ApiError("VALIDATION_FAILED", "Path device id does not match payload.");
    }
    const result = await service.ingestTelemetry(authenticatedDevice, body);
    return { status: result.accepted ? 202 : 200, body: result };
  }

  throw new ApiError("ROUTE_NOT_FOUND", "No such route.");
}

function requireUser(principal: Principal | null): string {
  if (principal?.kind !== "user") {
    throw new ApiError("UNAUTHENTICATED", "A signed-in user is required.");
  }
  return principal.userId;
}

function requireDevice(principal: Principal | null, pathDeviceId: string): string {
  if (principal?.kind !== "device") {
    throw new ApiError("UNAUTHENTICATED", "Device credentials are required.");
  }
  if (principal.deviceId !== pathDeviceId) {
    throw new ApiError("FORBIDDEN", "Device credentials do not match the requested device.");
  }
  return principal.deviceId;
}

function parseBody<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError("VALIDATION_FAILED", "Request body failed validation.", result.error.issues);
  }
  return result.data;
}
