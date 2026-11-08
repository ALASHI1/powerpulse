import type { DeviceEvent } from "@powerpulse/shared-types";

/**
 * Delivers user-facing notifications (FCM/APNs in production).
 * Implementations MUST treat `event.eventId` as an idempotency key.
 */
export interface Notifier {
  notify(event: DeviceEvent): Promise<"sent" | "duplicate" | "skipped">;
}

/** Test/dev notifier. Dedupes on eventId and records what would have been sent. */
export class RecordingNotifier implements Notifier {
  readonly sent: DeviceEvent[] = [];
  private readonly seen = new Set<string>();

  async notify(event: DeviceEvent): Promise<"sent" | "duplicate" | "skipped"> {
    if (this.seen.has(event.eventId)) {
      return "duplicate";
    }
    this.seen.add(event.eventId);
    this.sent.push({ ...event });
    return "sent";
  }
}
