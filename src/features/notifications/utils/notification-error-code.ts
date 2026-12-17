import { ZodError } from "zod";
import type { DeadLetterErrorCode } from "../schemas/notification-job.schema";

// Node and ioredis report a Redis that cannot be reached with one of these.
const NETWORK_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EPIPE",
]);
const TIMEOUT_CODES = new Set(["ETIMEDOUT", "ESOCKETTIMEDOUT"]);

/**
 * Turns whatever a job threw into ONE code of the closed list. The raw message is never copied:
 * it can carry an address, an endpoint URL or a value from a query.
 */
export function errorCodeOf(error: unknown): DeadLetterErrorCode {
  if (error instanceof ZodError) return "INVALID_JOB";
  if (!(error instanceof Error)) return "UNKNOWN";

  const code = (error as Error & { code?: unknown }).code;
  if (typeof code === "string" && TIMEOUT_CODES.has(code)) return "TIMEOUT";
  if (typeof code === "string" && NETWORK_CODES.has(code)) {
    return "REDIS_UNAVAILABLE";
  }
  // ioredis names: MaxRetriesPerRequestError, "Connection is closed.", "Stream isn't writeable".
  if (
    error.name === "MaxRetriesPerRequestError" ||
    /connection is closed|stream isn't writeable|redis/i.test(error.message)
  ) {
    return "REDIS_UNAVAILABLE";
  }
  if (error.name === "TimeoutError" || /timed? ?out/i.test(error.message)) {
    return "TIMEOUT";
  }
  return "UNKNOWN";
}
