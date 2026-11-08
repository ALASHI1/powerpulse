import type { SimulatedAction } from "./scenario.js";

export interface SendResult {
  readonly status: number;
  readonly body: unknown;
}

export interface RunOptions {
  /** Delivers one action to the backend. Injected so tests need no network. */
  readonly send: (action: SimulatedAction) => Promise<SendResult>;
  /** Waits until the given offset. Injected so tests do not sleep. */
  readonly wait: (ms: number) => Promise<void>;
  readonly log?: (line: string) => void;
}

export interface RunSummary {
  readonly sent: number;
  readonly accepted: number;
  readonly failed: number;
}

/**
 * Plays actions in order. A failed delivery is logged and counted, never thrown: a real device
 * keeps running when a request fails, and so should its simulator.
 */
export async function runActions(actions: readonly SimulatedAction[], options: RunOptions): Promise<RunSummary> {
  const log = options.log ?? (() => undefined);
  let sent = 0;
  let accepted = 0;
  let failed = 0;
  let previousMs = actions[0]?.atMs ?? 0;

  for (const action of actions) {
    await options.wait(action.atMs - previousMs);
    previousMs = action.atMs;
    sent += 1;
    try {
      const result = await options.send(action);
      if (result.status === 202) {
        accepted += 1;
        log(`[SIMULATED] ${action.kind} ${action.payload.sequence} accepted`);
      } else {
        failed += 1;
        log(`[SIMULATED] ${action.kind} ${action.payload.sequence} rejected: HTTP ${result.status}`);
      }
    } catch (error) {
      failed += 1;
      log(`[SIMULATED] ${action.kind} ${action.payload.sequence} network error: ${String(error)}`);
    }
  }

  return { sent, accepted, failed };
}
