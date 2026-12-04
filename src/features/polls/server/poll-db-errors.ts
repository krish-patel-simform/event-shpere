import "server-only";
import { DrizzleQueryError } from "drizzle-orm";

// Pure (no database client), so the service and its tests can use it without a connection.

export const POLL_ONE_OPEN_CONSTRAINT = "polls_one_open_per_session";
export const POLL_SINGLE_VOTE_CONSTRAINT = "poll_votes_single_choice_unique";
const POLL_VOTE_PK = "poll_votes_poll_id_user_id_option_id_pk";

/** True when Postgres refused a write because of this unique index or key (23505). */
export function isUniqueViolation(
  error: unknown,
  constraint: string | readonly string[],
): boolean {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  if (typeof cause !== "object" || cause === null) return false;
  const { code, constraint: name } = cause as {
    code?: unknown;
    constraint?: unknown;
  };
  const names = typeof constraint === "string" ? [constraint] : constraint;
  return code === "23505" && typeof name === "string" && names.includes(name);
}

/** The database refused a second vote of one person (single-choice index, or the same option twice). */
export const isDuplicateVote = (error: unknown) =>
  isUniqueViolation(error, [POLL_SINGLE_VOTE_CONSTRAINT, POLL_VOTE_PK]);
