import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env";
import { ServiceUnavailableError, UnauthorizedError } from "./errors";

/**
 * Lets a scheduled job (Vercel Cron) in, and nobody else. Vercel calls the route with
 * `Authorization: Bearer <CRON_SECRET>` when the project has that variable; this checks it.
 *
 * - No secret configured: 503, never "open". A missing secret must not turn the job into a public
 *   URL that anyone can trigger.
 * - Wrong or missing header: 401.
 * - Both sides are hashed first, so the two buffers always have the same length (timingSafeEqual
 *   needs that) and the comparison reveals neither the secret nor its length.
 */
export function assertCronRequest(req: Request): void {
  const secret = env.CRON_SECRET;
  if (!secret) {
    throw new ServiceUnavailableError(
      "CRON_NOT_CONFIGURED",
      "The scheduled job is not configured",
    );
  }

  const given = createHash("sha256")
    .update(req.headers.get("authorization") ?? "")
    .digest();
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  if (!timingSafeEqual(given, expected)) {
    throw new UnauthorizedError("Invalid cron credentials");
  }
}
