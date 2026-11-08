/**
 * SIMULATOR CLI. Plays a named scenario against a running PowerPulse backend.
 *
 *   npm run sim -- --url http://127.0.0.1:8787 --device PP-000001 --scenario power-cut-restore --speed 60
 *
 * --speed N compresses waiting time. Default 1 (real time). Values above 1 shorten the gaps, so the
 * backend's real-clock offline threshold (90 s) will NOT trigger as it would for real hardware.
 * Use speed 1 for offline/restoration checks. Every line is prefixed [SIMULATED].
 * Output is not evidence of real hardware behaviour.
 */
import { buildScenario, SCENARIOS, type ScenarioName } from "./scenario.js";
import { runActions, type SendResult } from "./runner.js";
import type { SimulatedAction } from "./scenario.js";

interface CliArgs {
  url: string;
  device: string;
  scenario: ScenarioName;
  speed: number;
  firmware: string;
  seed: number;
}

function parseArgs(argv: readonly string[]): CliArgs {
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!key?.startsWith("--") || value === undefined) {
      throw new Error(`Malformed argument near "${key ?? ""}". Use --key value pairs.`);
    }
    values.set(key.slice(2), value);
  }
  const scenario = (values.get("scenario") ?? "nominal") as ScenarioName;
  if (!(scenario in SCENARIOS)) {
    throw new Error(`Unknown scenario "${scenario}". Options: ${Object.keys(SCENARIOS).join(", ")}`);
  }
  return {
    url: values.get("url") ?? "http://127.0.0.1:8787",
    device: values.get("device") ?? "PP-000001",
    scenario,
    speed: Number(values.get("speed") ?? "1"),
    firmware: values.get("firmware") ?? "1.0.0",
    seed: Number(values.get("seed") ?? "1"),
  };
}

/**
 * Timestamps are rebased to wall-clock at send time. The backend judges staleness and offline
 * state against its real clock, so simulated timestamps must not drift away from it.
 */
async function postAction(baseUrl: string, device: string, action: SimulatedAction): Promise<SendResult> {
  const now = new Date().toISOString();
  const path = action.kind === "heartbeat" ? "heartbeat" : "telemetry";
  const payload =
    action.kind === "heartbeat"
      ? { ...action.payload, sentAt: now }
      : { ...action.payload, measuredAt: now };
  const response = await fetch(`${baseUrl}/v1/devices/${device}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-pp-dev-device": device },
    body: JSON.stringify(payload),
  });
  const body: unknown = await response.json().catch(() => null);
  return { status: response.status, body };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const actions = buildScenario({
    deviceId: args.device,
    firmwareVersion: args.firmware,
    startAt: new Date(),
    segments: SCENARIOS[args.scenario],
    seed: args.seed,
  });

  console.log(`[SIMULATED] scenario=${args.scenario} device=${args.device} actions=${actions.length}`);

  const summary = await runActions(actions, {
    send: (action) => postAction(args.url, args.device, action),
    wait: (ms) => (args.speed === 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms / args.speed))),
    log: (line) => console.log(line),
  });

  console.log(`[SIMULATED] done sent=${summary.sent} accepted=${summary.accepted} failed=${summary.failed}`);
  if (summary.failed > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
