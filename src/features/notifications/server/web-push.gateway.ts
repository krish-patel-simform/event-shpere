import "server-only";
import { env } from "../../../config/env";

// The ONLY file that imports `web-push`. It sends one message to one device and answers with one of
// five plain results, so the push worker never has to know the library's errors or the push
// services' status codes, and tests replace this whole file with a fake instead of the library.
//
// The library is loaded with `import()` at the moment of the first send, not at the top of the
// file. Every feature that imports `notifications/server` reaches this file, and most of them
// never send a push: they should not pay for loading it. (It also keeps the library, which is
// published as an ES module only, out of every Jest test that merely imports the server code.)
//
// Nothing that identifies a device or a person is ever copied out of here: a WebPushError carries
// the device's endpoint URL and the push service's reply, so an error is turned into a result and
// then dropped. It is never logged, returned or stored.

/** What the push service needs to reach one device: the row of `push_subscriptions`. */
export type PushTarget = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

/** How soon the push service should deliver it: "high" wakes a sleeping phone, "low" can wait. */
export type PushUrgency = "very-low" | "low" | "normal" | "high";

export type PushOptions = {
  /** How long the push service keeps the message if the device is off, in seconds. */
  ttlSeconds?: number;
  urgency?: PushUrgency;
};

/**
 * What happened to one device:
 *  - sent            the push service accepted the message.
 *  - gone            404 / 410: the subscription is dead for good. Disable it, never retry.
 *  - retry           it may work later. `reason` says why: "rate_limited" (429) or
 *                    "unavailable" (5xx, a timeout or a lost connection).
 *  - fatal           our request is wrong (bad VAPID key, payload too large, bad subscription):
 *                    a retry sends the same thing again, so it cannot help. Report it.
 *  - not_configured  the VAPID settings are missing on this server: nothing was sent.
 */
export type PushResult =
  | { status: "sent" }
  | { status: "gone" }
  | { status: "retry"; reason: "rate_limited" | "unavailable" }
  | { status: "fatal" }
  | { status: "not_configured" };

/**
 * The most bytes of payload we send. The Web Push limit is about 4 KB (the library does not check
 * it; a push service answers 413). The message builder cuts the text to fit under this.
 */
export const PUSH_MAX_PAYLOAD_BYTES = 3_800;

/** A device that does not answer within this time counts as a failed try (then "retry"). */
const SEND_TIMEOUT_MS = 10_000;

/** A message nobody picked up within a day is no longer worth showing. */
const DEFAULT_TTL_SECONDS = 24 * 60 * 60;

// Errors Node raises when the connection to the push service fails: these can pass by themselves.
const NETWORK_ERROR_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "EPIPE",
]);

/** The three settings that make sending possible, or null when one is missing. */
function readVapid() {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = env.VAPID_PRIVATE_KEY;
  const subject = env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

/** The HTTP status the push service answered with, when the error carries one. */
function statusCodeOf(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const { statusCode } = error as { statusCode?: unknown };
  return typeof statusCode === "number" ? statusCode : undefined;
}

/**
 * Turns a failed send into a result. By the status when there is one (that is what the push
 * services use to say "dead device" or "slow down"); with no status it is the connection or the
 * library: a lost connection or a timeout may pass, anything else (a key the library refuses) is
 * ours to fix and a retry would only repeat it.
 */
export function classifyPushError(
  error: unknown,
): Exclude<PushResult, { status: "sent" | "not_configured" }> {
  const statusCode = statusCodeOf(error);
  if (statusCode !== undefined) {
    if (statusCode === 404 || statusCode === 410) return { status: "gone" };
    if (statusCode === 429) return { status: "retry", reason: "rate_limited" };
    if (statusCode >= 500) return { status: "retry", reason: "unavailable" };
    return { status: "fatal" }; // 400, 401, 403, 413 ...
  }

  if (error instanceof Error) {
    const { code } = error as Error & { code?: unknown };
    if (typeof code === "string" && NETWORK_ERROR_CODES.has(code)) {
      return { status: "retry", reason: "unavailable" };
    }
    if (error.message === "Socket timeout") {
      return { status: "retry", reason: "unavailable" };
    }
  }
  return { status: "fatal" };
}

export const webPushGateway = {
  /** Whether this server has the VAPID settings: the card says "not set up" when it has not. */
  isConfigured(): boolean {
    return readVapid() !== null;
  },

  /**
   * Sends `payload` (already a string, already cut to PUSH_MAX_PAYLOAD_BYTES) to one device. Never
   * throws: every outcome is a result. The VAPID details go in with each call instead of being set
   * globally, so a missing setting is noticed here and one call cannot affect another.
   */
  async sendPushNotification(
    target: PushTarget,
    payload: string,
    options: PushOptions = {},
  ): Promise<PushResult> {
    const vapid = readVapid();
    if (!vapid) return { status: "not_configured" };
    if (Buffer.byteLength(payload, "utf8") > PUSH_MAX_PAYLOAD_BYTES) {
      return { status: "fatal" };
    }

    try {
      const { sendNotification } = await import("web-push");
      await sendNotification(
        {
          endpoint: target.endpoint,
          keys: { p256dh: target.p256dh, auth: target.auth },
        },
        payload,
        {
          vapidDetails: vapid,
          TTL: options.ttlSeconds ?? DEFAULT_TTL_SECONDS,
          urgency: options.urgency ?? "normal",
          timeout: SEND_TIMEOUT_MS,
        },
      );
      return { status: "sent" };
    } catch (error) {
      return classifyPushError(error);
    }
  },
};

export type WebPushGateway = typeof webPushGateway;
