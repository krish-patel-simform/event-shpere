import { ApiError } from "./base-api.service";

/**
 * The request never got an answer: no connection, a timeout, a failed DNS lookup, or the server
 * is down. (toApiError in base-api.service gives these the code "NETWORK_ERROR" and status 0.)
 * A 4xx or 5xx is NOT a network error: the server did answer.
 */
export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.code === "NETWORK_ERROR";
}

/**
 * A network error while the browser itself says it has no connection. Trying again cannot work
 * until the connection is back, so there is no point in retrying or waiting.
 */
export function isOfflineFailure(error: unknown): boolean {
  return (
    isNetworkError(error) &&
    typeof navigator !== "undefined" &&
    !navigator.onLine
  );
}
