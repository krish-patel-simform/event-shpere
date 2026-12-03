import "server-only";

// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import { ServiceUnavailableError } from "../http/errors";
import { reportFailure } from "../http/report-failure";
import { throwIfStaleCursor } from "../http/stale-cursor";

/** The paging part of a response for one page of a Stripe list (Stripe has no total and no page numbers). */
export type CursorPageMeta = {
  pageSize: number;
  hasNext: boolean;
  hasPrevious: boolean;
  /** The id of the page's LAST row: the next page is the rows older than it. Null on an empty page. */
  nextCursor: string | null;
  /** The id of the page's FIRST row: the previous page is the rows newer than it. Null on an empty page. */
  previousCursor: string | null;
};

/**
 * One read of a page of a Stripe list, with the failure rules every Stripe list read of ours shares:
 * - a cursor Stripe refuses is the caller's mistake: it becomes a 400 and is NOT reported;
 * - any other failure is reported WITHOUT data (`reportFailure` keeps only a description, never the
 *   raw error) and answers 503. "No rows" would be a lie when Stripe did not answer.
 * `failureLabel` names the feature and the step for the report, e.g. "[earnings] Stripe ledger failed:".
 */
export async function readStripePage<T>(
  read: () => Promise<T>,
  failureLabel: string,
): Promise<T> {
  try {
    return await read();
  } catch (error) {
    throwIfStaleCursor(error);
    reportFailure(failureLabel, error);
    throw new ServiceUnavailableError(
      "STRIPE_UNAVAILABLE",
      "Stripe is not available right now. Please try again.",
    );
  }
}

/**
 * The paging flags of one page, with Stripe's own cursor paging passed straight through (one Stripe
 * call per page, nothing read in advance). `hasMore` is Stripe's `has_more` for the direction asked:
 * - no cursor: the newest page; `hasNext` is `hasMore`, there is no previous page;
 * - `after` (older rows): there is a page before it, so `hasPrevious` is true (when the page has
 *   rows), and `hasNext` is `hasMore`;
 * - `before` (newer rows): there is a page after it (the one we came from), so `hasNext` is true
 *   (when the page has rows), and `hasPrevious` is `hasMore`.
 * The cursors handed back are the page's last and first rows.
 */
export function cursorPageMeta(
  rows: readonly { id: string }[],
  hasMore: boolean,
  query: { pageSize: number; after?: string; before?: string },
): CursorPageMeta {
  const goingBack = query.before !== undefined;
  return {
    pageSize: query.pageSize,
    hasNext: goingBack ? rows.length > 0 : hasMore,
    hasPrevious: goingBack
      ? hasMore
      : query.after !== undefined && rows.length > 0,
    nextCursor: rows.at(-1)?.id ?? null,
    previousCursor: rows[0]?.id ?? null,
  };
}
