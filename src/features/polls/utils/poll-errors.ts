import { ApiError } from "../../../core/api-client/base-api.service";

/** What the polls API's 409 and 403 codes mean to the person, in the words of the screen. */
const MESSAGES: Record<string, string> = {
  POLL_NOT_DRAFT:
    "This poll can't be changed any more. A draft can be edited or deleted, and an open poll only changes who sees its results.",
  POLL_NOT_OPEN: "This poll is not open.",
  SESSION_CANCELLED: "This session was cancelled, so it can't take new polls.",
  EVENT_NOT_PUBLISHED:
    "The event isn't published yet. Publish it before opening a poll.",
  SESSION_NOT_SCHEDULED:
    "The session isn't scheduled yet. Schedule it before opening a poll.",
  REGISTRATION_REQUIRED: "Book a seat in this session to see its polls.",
  ALREADY_VOTED: "You already voted in this poll.",
  NO_VOTE: "You have no vote in this poll to remove.",
};

/**
 * One sentence for a failed polls request: the code's own words when we know it, else the server's
 * message, else a generic one. Never a stack trace or a status number.
 */
export function pollErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong. Try again.";
  const known = MESSAGES[error.code];
  if (known) return known;
  // The closing time was refused (it passed while the form was open, or it is later than 2 hours
  // after the session ends): say why. A chosen length is refused as `closesInMinutes`.
  const closingTime =
    error.fieldErrors.closedAt?.[0] ?? error.fieldErrors.closesInMinutes?.[0];
  if (closingTime) return `${closingTime}.`;
  if (error.status === 403) return "You can't do this in this session.";
  if (error.status === 404) return "We couldn't find this poll or session.";
  return error.message || "Something went wrong. Try again.";
}
