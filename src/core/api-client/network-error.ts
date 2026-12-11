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
 * A refresh failed but the query still holds data (the copy kept on the device, or the last answer):
 * may that data be shown instead of the error? Only when the failure is a NETWORK error (no answer
 * at all), because then nothing says the data is wrong, only that it could not be refreshed. Any
 * answer from the server (a 500, a 403, a 401) is a real problem and must be shown, not hidden
 * behind an old copy.
 */
export function showsStoredCopy(query: {
  data: unknown;
  error: unknown;
}): boolean {
  return query.data !== undefined && isNetworkError(query.error);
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
