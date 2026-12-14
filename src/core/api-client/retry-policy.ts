import { ApiError } from "./base-api.service";
import { isOfflineFailure } from "./network-error";

/**
 * The default retry rule for every query: retry only failures that may pass next time (network,
 * 5xx), twice at most. Never retry:
 * - a 4xx (a 429 is one): the server has answered, asking again changes nothing;
 * - a 503: that is the server asking for time, so an instant retry only adds load;
 * - a network failure while the browser knows it is offline: it cannot pass until the connection
 *   is back, and retrying would only keep the page waiting. (React Query refetches on reconnect.)
 */
export function shouldRetryQuery(failureCount: number, error: Error): boolean {
  if (isOfflineFailure(error)) return false;
  return (
    failureCount < 2 &&
    !(
      error instanceof ApiError &&
      ((error.status >= 400 && error.status < 500) || error.status === 503)
    )
  );
}
