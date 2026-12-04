// Sample data of the speaker's submit-a-session form: the call for sessions has no API yet.

/** The "current time" of the sample submit form: a fixed value keeps its deadline text stable. */
export const SAMPLE_NOW = "2026-10-27T09:00:00.000Z";

/** The call for sessions the submit form sends to (sample). */
export const SAMPLE_SUBMISSION_CALL = {
  eventName: "Product Engineering Summit 2026",
  closesAt: "2026-11-15T23:59:00.000Z",
  /** Days an organizer takes to review, for the intro line. */
  reviewWorkingDays: 10,
  /** The event days (ISO dates) a speaker can say they are free on. */
  days: ["2026-12-03", "2026-12-04", "2026-12-05"],
} as const;
