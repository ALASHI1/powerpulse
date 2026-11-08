/**
 * End-to-end SIMULATED scenarios: simulator -> router -> device service -> repository.
 * Time is controlled by FixedClock, so every run is deterministic and needs no sleeping.
 * These prove backend logic only. They say nothing about physical hardware behaviour.
 */
import { describe, expect, it } from "vitest";
import {
  DeviceService,
  FixedClock,
  MemoryDeviceRepository,
  RecordingNotifier,
  handleRequest,
} from "@powerpulse/backend";
import { buildScenario, SCENARIOS, type ScenarioName, type Segment } from "../src/scenario.js";
import { runActions } from "../src/runner.js";

const DEVICE = "PP-000001";
const START = new Date("2026-11-08T12:00:00Z");

interface Harness {
  readonly service: DeviceService;
  readonly clock: FixedClock;
  readonly notifier: RecordingNotifier;
}

async function setup(): Promise<Harness> {
  const clock = new FixedClock(START);
  const notifier = new RecordingNotifier();
  const service = new DeviceService({ repository: new MemoryDeviceRepository(), notifier, clock });
  await service.provisionDevice({ deviceId: DEVICE, claimCode: "PULSE234", expiresAt: new Date(START.getTime() + 86_400_000) });
  await service.claimDevice("alice", { deviceId: DEVICE, claimCode: "PULSE234", displayName: "Home Power" });
  return { service, clock, notifier };
}

async function playScenario(name: ScenarioName | readonly Segment[], harness: Harness) {
  const actions = buildScenario({
    deviceId: DEVICE,
    firmwareVersion: "1.0.0",
    startAt: START,
    segments: typeof name === "string" ? SCENARIOS[name] : name,
    seed: 42,
  });

  const summary = await runActions(actions, {
    wait: async () => undefined,
    send: async (action) => {
      // atMs is absolute (epoch ms), so the clock is set directly to the action's time.
      harness.clock.set(new Date(action.atMs));
      const path = action.kind === "heartbeat" ? "heartbeat" : "telemetry";
      const res = await handleRequest(harness.service, {
        method: "POST",
        path: `/v1/devices/${DEVICE}/${path}`,
        principal: { kind: "device", deviceId: DEVICE },
        body: action.payload,
      });
      return { status: res.status, body: res.body };
    },
  });
  return { actions, summary };
}

describe("simulated scenarios", () => {
  it("nominal: all messages accepted, no restoration candidate, device stays POWER_AVAILABLE", async () => {
    const h = await setup();
    const { summary } = await playScenario("nominal", h);

    expect(summary.failed).toBe(0);
    expect(summary.accepted).toBe(summary.sent);
    expect(h.notifier.sent.map((e) => e.kind)).not.toContain("POWER_RESTORATION_CANDIDATE");

    const view = await h.service.getDeviceForUser("alice", DEVICE);
    expect(view).toMatchObject({ connectivityState: "ONLINE", powerState: "POWER_AVAILABLE" });
  });

  it("power-cut-restore: silence is never shown as POWER_AVAILABLE, and restoration is a single candidate", async () => {
    // Mid-outage check: replay only up to the start of the silent window, then look at the
    // device 200 s after its last message (the silent window runs from t=180 s to t=480 s).
    const h = await setup();
    const beforeRestore = await playScenario(SCENARIOS["power-cut-restore"].slice(0, 2), h);
    expect(beforeRestore.summary.failed).toBe(0);

    h.clock.set(new Date(START.getTime() + (150 + 200) * 1000));
    const duringSilence = await h.service.getDeviceForUser("alice", DEVICE);
    expect(duringSilence.connectivityState).toBe("OFFLINE");
    expect(duringSilence.powerState).toBe("DEVICE_OFFLINE");
    expect(duringSilence.powerState).not.toBe("POWER_AVAILABLE");

    // Full run: restoration comes back as a single candidate.
    const h2 = await setup();
    const { summary } = await playScenario("power-cut-restore", h2);
    expect(summary.failed).toBe(0);
    const candidates = h2.notifier.sent.filter((e) => e.kind === "POWER_RESTORATION_CANDIDATE");
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.detail).toMatch(/cannot be excluded/);
  });

  it("wifi-drop: produces the same candidate, because the backend cannot tell it apart from a power cut", async () => {
    const h = await setup();
    const { summary } = await playScenario("wifi-drop", h);
    expect(summary.failed).toBe(0);
    const candidates = h.notifier.sent.filter((e) => e.kind === "POWER_RESTORATION_CANDIDATE");
    expect(candidates).toHaveLength(1);
  });

  it("deterministic: the same seed yields identical action streams", () => {
    const a = buildScenario({ deviceId: DEVICE, firmwareVersion: "1.0.0", startAt: START, segments: SCENARIOS.nominal, seed: 7 });
    const b = buildScenario({ deviceId: DEVICE, firmwareVersion: "1.0.0", startAt: START, segments: SCENARIOS.nominal, seed: 7 });
    expect(a).toEqual(b);
  });

  it("every simulated voltage passes the shared telemetry contract", () => {
    const actions = buildScenario({ deviceId: DEVICE, firmwareVersion: "1.0.0", startAt: START, segments: SCENARIOS.nominal, seed: 3, voltageSpreadV: 60 });
    for (const action of actions) {
      if (action.kind === "telemetry") {
        expect(action.payload.estimatedMainsVoltage).toBeGreaterThanOrEqual(0);
        expect(["estimated", "out_of_range"]).toContain(action.payload.quality);
      }
    }
  });
});
