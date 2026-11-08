/**
 * LOCAL DEVELOPMENT SERVER ONLY. Serves the PowerPulse API over plain HTTP using an
 * in-memory repository seeded with one SIMULATED device.
 *
 * Authentication here is header-based and NOT secure. The server refuses to start unless
 * PP_DEV_AUTH=1 is set, and it refuses to start when NODE_ENV=production.
 *
 *   X-PP-Dev-User: <userId>        acts as a signed-in user
 *   X-PP-Dev-Device: <deviceId>    acts as an authenticated device
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import { systemClock } from "./clock.js";
import { DeviceService } from "./device-service.js";
import { MemoryDeviceRepository } from "./memory-repository.js";
import { RecordingNotifier } from "./notifications.js";
import { handleRequest, type ApiRequest, type Principal } from "./router.js";

/** Simulator-only identifiers. Never used for real hardware. */
export const SEEDED_SIMULATED_DEVICE_ID = "PP-000001";
export const SEEDED_SIMULATED_CLAIM_CODE = "PULSE234";
const MAX_BODY_BYTES = 64 * 1024;
const INVALID_JSON = Symbol("invalid-json");

export interface DevServer {
  readonly url: string;
  close(): Promise<void>;
}

export async function seedSimulatedDevice(service: DeviceService): Promise<void> {
  await service.provisionDevice({
    deviceId: SEEDED_SIMULATED_DEVICE_ID,
    claimCode: SEEDED_SIMULATED_CLAIM_CODE,
    expiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000),
  });
}

export async function startDevServer(port = 0): Promise<DevServer> {
  if (process.env["PP_DEV_AUTH"] !== "1") {
    throw new Error("Refusing to start: set PP_DEV_AUTH=1 to enable the insecure local dev server.");
  }
  if (process.env["NODE_ENV"] === "production") {
    throw new Error("Refusing to start the dev server with NODE_ENV=production.");
  }

  const service = new DeviceService({
    repository: new MemoryDeviceRepository(),
    notifier: new RecordingNotifier(),
    clock: systemClock,
  });
  await seedSimulatedDevice(service);

  const server = createServer(async (request, response) => {
    const body = await readJsonBody(request);
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const apiRequest: ApiRequest = {
      method: request.method ?? "GET",
      path: url.pathname,
      principal: principalFrom(request.headers),
      body: body === INVALID_JSON ? undefined : body,
    };
    const result = await handleRequest(service, apiRequest);
    send(response, result.status, result.body);
  });

  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", () => resolve()));
  const address = server.address();
  const actualPort = typeof address === "object" && address !== null ? address.port : port;

  return {
    url: `http://127.0.0.1:${actualPort}`,
    close: () => new Promise<void>((done, fail) => server.close((error) => (error ? fail(error) : done()))),
  };
}

function readJsonBody(request: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) return resolve(INVALID_JSON);
      const raw = Buffer.concat(chunks).toString("utf8");
      if (raw.length === 0) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(INVALID_JSON);
      }
    });
    request.on("error", () => resolve(INVALID_JSON));
  });
}

function principalFrom(headers: IncomingMessage["headers"]): Principal | null {
  const user = headers["x-pp-dev-user"];
  if (typeof user === "string" && user.length > 0) return { kind: "user", userId: user };
  const device = headers["x-pp-dev-device"];
  if (typeof device === "string" && device.length > 0) return { kind: "device", deviceId: device };
  return null;
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

// Run directly: `npm run dev -w @powerpulse/backend`
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env["PORT"] ?? 8787);
  startDevServer(port)
    .then((server) => {
      console.log(`[PowerPulse DEV ONLY, insecure header auth] listening on ${server.url}`);
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
