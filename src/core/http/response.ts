// Success envelopes: `{ data }`, or `{ data, meta }` for lists. Every route returns one of these.

export type PageMeta = { page: number; pageSize: number; total: number };

/**
 * For a public GET whose answer changes with the cookie (an admin sees more than a guest). The
 * URL is the same for both, so a cache that goes by the URL could hand one person's answer to the
 * other: `private, no-store` tells every cache not to keep it, and `Vary: Cookie` is the safety
 * net if one keeps it anyway (one copy per cookie). Pass it as `init.headers`.
 */
export const PER_USER_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
} as const;

/**
 * The answer of a public GET that shows MORE to a manager (an admin) than to everyone else, for
 * the viewer it is built for. A manager's answer is marked `no-store` (PER_USER_HEADERS), which the
 * service worker takes as "never save this copy". Everyone else gets the same plain answer, which
 * is safe to save for offline use; `private` still keeps shared caches (the CDN) from keeping it,
 * because the URL is the same for the manager.
 */
export function viewerDependentHeaders(canManage: boolean) {
  return canManage
    ? PER_USER_HEADERS
    : ({
        "Cache-Control": "private, max-age=0, must-revalidate",
        Vary: "Cookie",
      } as const);
}

/**
 * For a public GET whose answer is the SAME for everyone (no cookie, no role changes it): the
 * CDN may keep it for 30 seconds and serve a slightly older copy for 60 more while it fetches a
 * fresh one, so 10,000 people opening one event page cost one database query, not 10,000. The
 * price is that an edit (publish, cancel) can take up to about 90 seconds to show for guests.
 *
 * Two headers, because browsers and the CDN must behave differently:
 * - `Cache-Control` is for the BROWSER: `max-age=0, must-revalidate` = never answer from your own
 *   copy, always ask. It must not carry `stale-while-revalidate`: browsers apply that directive to
 *   their own cache too, and would answer a refetch with the old copy (a registration's "seats
 *   left" stayed the same until a second reload).
 * - `Vercel-CDN-Cache-Control` is for Vercel's CDN only: it holds the 30 s + 60 s rule, and Vercel
 *   strips it before the answer reaches the browser (https://vercel.com/docs/caching/cache-control-headers).
 *
 * Never use it for a route that reads the viewer (use PER_USER_HEADERS there) and never on an
 * error response: it is only passed in `ok()` / `paginated()`, so a 404, 429 or 503 is not kept.
 * Pass as `init.headers`.
 */
export const PUBLIC_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=0, must-revalidate",
  "Vercel-CDN-Cache-Control": "s-maxage=30, stale-while-revalidate=60",
} as const;

export function ok<T>(data: T, init?: ResponseInit): Response {
  return Response.json({ data }, { status: 200, ...init });
}

/** `meta` may carry more than the paging fields (e.g. a total of a different kind). */
export function paginated<T, M extends PageMeta = PageMeta>(
  data: T[],
  meta: M,
  init?: ResponseInit,
): Response {
  return Response.json({ data, meta }, { status: 200, ...init });
}

/**
 * A list read by cursor (Stripe's `starting_after` / `ending_before`), which has no page number and
 * no total: `meta` carries whatever the cursors need (`hasNext`, `nextCursor`, ...). Same
 * `{ data, meta }` envelope as `paginated`, so the client parses it the same way.
 */
export function cursorPaginated<T, M extends object>(
  data: T[],
  meta: M,
  init?: ResponseInit,
): Response {
  return Response.json({ data, meta }, { status: 200, ...init });
}

/** 201. Pass `location` (the new resource's URL) so clients know where it lives. */
export function created<T>(data: T, location?: string): Response {
  return Response.json(
    { data },
    { status: 201, headers: location ? { Location: location } : undefined },
  );
}

/** 204: success with no body (e.g. DELETE). */
export function noContent(): Response {
  return new Response(null, { status: 204 });
}

export type ErrorBody = {
  error: { code: string; message: string; details?: unknown };
};

/** `headers` is for the few errors that must send one, such as `Retry-After` on a 429. */
export function errorResponse(
  status: number,
  error: ErrorBody["error"],
  headers?: HeadersInit,
): Response {
  return Response.json({ error } satisfies ErrorBody, { status, headers });
}
