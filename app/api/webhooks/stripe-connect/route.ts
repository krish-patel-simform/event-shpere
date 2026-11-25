import { ok, route, ValidationError } from "@/src/core/http";
import { stripeConnectWebhookService } from "@/src/features/payments/server";

// Stripe calls this when a connected account changes (verification done, restricted, closed...).
// Public on purpose: Stripe has no session, and the signature in `Stripe-Signature` IS the
// credential. No rate limit: Stripe sends from a few addresses, and refusing a real event only
// delays it. Stripe sends no `Origin`, so the CSRF guard lets it through.
//
// What we answer is all Stripe looks at: any 2xx = "received, do not send again"; anything else
// (400, 5xx, a timeout) = "send it again later". The body is ignored.
export const POST = route(
  { auth: "public", rateLimit: "none" },
  async ({ req }) => {
    const signature = req.headers.get("stripe-signature");
    if (!signature) throw new ValidationError("Missing webhook signature");

    // The RAW text: the signature covers the exact bytes, so never req.json() before this.
    const rawBody = await req.text();
    await stripeConnectWebhookService.handle(rawBody, signature);
    return ok({ received: true });
  },
);
