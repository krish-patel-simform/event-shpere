"use client";

import { useState } from "react";

/** The cursors of one page of a list the API sends back; absent while nothing is loaded yet. */
type CursorMeta =
  { nextCursor?: string | null; previousCursor?: string | null } | undefined;

/** Which page is shown: the newest (neither), the rows older than a row (`after`) or newer than it (`before`). */
type Cursor = { after?: string; before?: string };

/**
 * The memory of a list that pages by cursor (Stripe's lists keep nothing between calls): the page
 * size and the cursor of the page being shown. Next asks for the rows older than the last row of
 * this page (`after`), Previous for the rows newer than its first row (`before`). A cursor only
 * makes sense for the list it came from, so changing the page size, or anything the list is
 * filtered by (call `backToNewest`), starts again from the newest page.
 */
export function usePageByCursor(initialPageSize = 10) {
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [cursor, setCursor] = useState<Cursor>({});

  return {
    pageSize,
    /** Send these with the read. */
    after: cursor.after,
    before: cursor.before,
    /** Call whenever a filter changes. */
    backToNewest: () => setCursor({}),
    changePageSize: (size: number) => {
      setPageSize(size);
      setCursor({});
    },
    /** Does nothing when the page has no next cursor (nothing to go to, or still loading). */
    goNext: (meta: CursorMeta) => {
      if (meta?.nextCursor) setCursor({ after: meta.nextCursor });
    },
    /** Does nothing when the page has no previous cursor. */
    goPrevious: (meta: CursorMeta) => {
      if (meta?.previousCursor) setCursor({ before: meta.previousCursor });
    },
  };
}
