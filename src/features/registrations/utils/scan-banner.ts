import type { CheckInResultTone } from "./check-in-result";

// The banner drawn on the camera. The person holding the ticket looks at the camera, not at the
// status panel, so the camera itself says what happened to their ticket and when to show the
// next one. The status panel still carries the full answer for the door staff.

/** How long a moment stays on the camera before it goes back to "Ready" (ms). */
export const BANNER_MS = 3_000;

/** The door's answer to a scanned ticket, boiled down for the banner. */
export type ScanAnswer = {
  /** The number of the scan in the door's line: later scans have higher numbers. */
  id: number;
  /**
   * Tells one answer from the next (the answer's own object), so each is shown once. A scan sent
   * again with "Try again" keeps its id but gets a new answer, so the id alone is not enough.
   */
  token: object;
  tone: CheckInResultTone;
  /** "Checked in", "Already checked in for this day", "This ticket was cancelled"… */
  title: string;
  /** Who the ticket is for, when the answer named them. */
  name: string | null;
};

/** What is happening at the camera. */
export type ScanMoment =
  | { kind: "ready" }
  /** The QR was read and its request is on the way: the ticket can be lowered. */
  | { kind: "scanned"; code: string }
  /** The same QR is still in view: it was already taken. */
  | { kind: "repeat" }
  /** A QR that is not a ticket code. Nothing was sent. */
  | { kind: "not-ticket" }
  | { kind: "answer"; answer: ScanAnswer };

/**
 * Is `answer` one the camera has not shown yet? A later scan always is; the same scan is only
 * when it was answered again (Try again); an earlier scan never is.
 */
export function isNewerAnswer(
  answer: ScanAnswer,
  shown: ScanAnswer | null,
): boolean {
  if (!shown) return true;
  if (answer.id !== shown.id) return answer.id > shown.id;
  return answer.token !== shown.token;
}

export type BannerTone = CheckInResultTone | "info" | "neutral";

export type ScanBanner = { tone: BannerTone; title: string; detail: string };

/** The words and colour of a moment. */
export function scanBanner(moment: ScanMoment): ScanBanner {
  switch (moment.kind) {
    case "ready":
      return {
        tone: "neutral",
        title: "Ready",
        detail: "Show a ticket's QR to the camera.",
      };
    case "scanned":
      return {
        // Blue, not green: the camera did its job, but the door has not answered yet. Green is
        // kept for "let them in".
        tone: "info",
        title: "Scanned ✓",
        detail: `${moment.code} is being checked. Next ticket, please.`,
      };
    case "repeat":
      return {
        tone: "neutral",
        title: "Already scanned",
        detail: "Next ticket, please.",
      };
    case "not-ticket":
      return {
        tone: "warning",
        title: "Not a ticket QR",
        detail: "That QR is not an EventSphere ticket. Nothing was sent.",
      };
    case "answer": {
      const { answer } = moment;
      // Only a green answer says "next": for anything else the staff must look at the panel.
      const detail =
        answer.tone === "success"
          ? "Next ticket, please."
          : "Check the answer in the status panel.";
      return {
        tone: answer.tone,
        title: answer.title,
        detail: answer.name ? `${answer.name}. ${detail}` : detail,
      };
    }
  }
}
