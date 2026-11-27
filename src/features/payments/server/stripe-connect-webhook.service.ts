import "server-only";
import { env } from "../../../config/env";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ServiceUnavailableError,
  ValidationError,
} from "../../../core/http/errors";
import {
  payoutAccountService,
  type PayoutAccountService,
} from "./payout-account.service";
import * as stripeConnectGateway from "./stripe-connect.gateway";
import {
  stripeWebhookEventRepository,
  type StripeWebhookEventRepository,
} from "./stripe-webhook-event.repository";

/**
 * The v2 account events we react to. On any of them the answer is the same: read the account on
 * Stripe again and copy its state (the events only say "something changed", never the data).
 */
export const ACCOUNT_EVENT_TYPES: ReadonlySet<string> = new Set([
  "v2.core.account.updated",
  "v2.core.account.closed",
  "v2.core.account[configuration.recipient].capability_status_updated",
  "v2.core.account[configuration.recipient].updated",
  "v2.core.account[requirements].updated",
]);

/** What happened to a delivery. Stripe only needs "2xx or not": the route never shows this. */
export type WebhookOutcome = "processed" | "duplicate" | "ignored";

export type StripeConnectWebhookDeps = {
  webhookEventRepository: Pick<
    StripeWebhookEventRepository,
    "hasProcessed" | "record"
  >;
  payoutAccountService: Pick<PayoutAccountService, "syncByStripeAccountId">;
  gateway: Pick<typeof stripeConnectGateway, "verifyNotification">;
  /** Signing secret of the Stripe event destination for these events. */
  secret: string | undefined;
};

export function createStripeConnectWebhookService({
  webhookEventRepository,
  payoutAccountService,
  gateway,
  secret,
}: StripeConnectWebhookDeps) {
  return {
    /**
     * Handles one delivery. Throws a 400 when the signature is wrong (nothing is touched), and
     * lets a Stripe or database failure bubble up as 5xx ON PURPOSE: a non-2xx answer is how
     * Stripe knows to send the event again.
     */
    async handle(rawBody: string, signature: string): Promise<WebhookOutcome> {
      if (!secret) {
        throw new ServiceUnavailableError(
          "WEBHOOK_NOT_CONFIGURED",
          "The webhook is not configured",
        );
      }

      let event: ReturnType<typeof gateway.verifyNotification>;
      try {
        event = gateway.verifyNotification(rawBody, signature, secret);
      } catch {
        // Wrong secret, edited body or a replay that is too old. Never say which.
        console.warn(
          "[payments] connect webhook: a delivery failed verification",
        );
        throw new ValidationError("Invalid webhook signature");
      }

      let outcome: WebhookOutcome;
      if (await webhookEventRepository.hasProcessed(event.id)) {
        // Stripe delivers at least once: the same event can arrive twice.
        outcome = "duplicate";
      } else if (
        !ACCOUNT_EVENT_TYPES.has(event.type) ||
        !event.relatedObjectId
      ) {
        outcome = "ignored";
      } else {
        // Safe to repeat (it only copies Stripe's current state), so no transaction is held open
        // across the Stripe call. An account we do not know is not an error: a retry would not
        // help.
        await payoutAccountService.syncByStripeAccountId(event.relatedObjectId);

        // Recorded AFTER success: a failure above means no record, so the retry is processed.
        await webhookEventRepository.record(event.id, event.type);
        outcome = "processed";
      }

      // One line per verified delivery (type, event id, what happened; nothing personal), so a
      // delivery that arrives and is ignored shows in the server's own terminal.
      console.info("[payments] connect webhook delivery", {
        type: event.type,
        eventId: event.id,
        outcome,
      });
      return outcome;
    },
  };
}

export type StripeConnectWebhookService = ReturnType<
  typeof createStripeConnectWebhookService
>;

export const stripeConnectWebhookService = createStripeConnectWebhookService({
  webhookEventRepository: stripeWebhookEventRepository,
  payoutAccountService,
  gateway: stripeConnectGateway,
  secret: env.STRIPE_CONNECT_WEBHOOK_SECRET,
});
