import type { ScannerErrorKind } from "@yudiel/react-qr-scanner";
import { normalizeTicketCode } from "./check-in-result";

/** What the staff read when the camera cannot start: what happened and what to do instead. */
export function cameraProblem(kind: ScannerErrorKind): string {
  switch (kind) {
    case "permission-denied":
      return "The camera is blocked. Allow the camera for this site in your browser settings, then start it again.";
    case "no-camera":
      return "No camera was found on this device. Type the ticket code instead.";
    case "in-use":
      return "The camera is being used by another app or tab. Close it, then start the camera again.";
    case "insecure-context":
      return "The camera only works on a secure (https) page. Type the ticket code instead.";
    case "unsupported":
      return "This browser cannot use the camera to scan. Type the ticket code instead.";
    default:
      return "The camera could not start. Try again, or type the ticket code.";
  }
}

/**
 * How long the same QR is ignored after the camera last saw it. A phone held in front of the
 * camera is read many times a second; without this the one ticket would be sent again and again
 * (and answer "Already checked in" each time).
 */
export const SCAN_COOLDOWN_MS = 4_000;

/** What to do with one camera reading. */
export type ScanDecision =
  /** A ticket code we have not just seen: send it to the door's line. */
  | { kind: "accept"; code: string }
  /** The same QR again within the cooldown: do nothing, say nothing. */
  | { kind: "repeat" }
  /** Not a ticket code (a website's QR, a sentence): never sent, the staff are told once. */
  | { kind: "not-a-ticket" };

// Ticket codes are letters and digits only. A URL, a sentence or a wifi QR has other characters.
const TICKET_SHAPE = /^[A-Z0-9]+$/;

/**
 * Remembers what the camera read lately and decides what each new reading is. The camera keeps
 * going while earlier codes are still being checked: a DIFFERENT QR is accepted at once (it joins
 * the door's line), only the SAME QR is held back. Seeing a QR again extends its cooldown, so a
 * ticket left in front of the camera is sent once, not once every few seconds.
 *
 * `now` is a parameter so tests do not need real time.
 */
export function createScanGuard(now: () => number = Date.now) {
  const lastSeen = new Map<string, number>();

  return {
    read(raw: string): ScanDecision {
      const at = now();
      for (const [key, seenAt] of lastSeen) {
        if (at - seenAt >= SCAN_COOLDOWN_MS) lastSeen.delete(key);
      }

      // What was read, as the door would type it: trimmed and upper case. Too long reads as null.
      const key = raw.trim().toUpperCase();
      const recently = lastSeen.has(key);
      lastSeen.set(key, at);
      if (recently) return { kind: "repeat" };

      const code = normalizeTicketCode(raw);
      if (!code || !TICKET_SHAPE.test(code)) return { kind: "not-a-ticket" };
      return { kind: "accept", code };
    },

    /** Forgets everything: a new door or day starts clean, and a re-opened camera may re-read. */
    reset() {
      lastSeen.clear();
    },
  };
}
