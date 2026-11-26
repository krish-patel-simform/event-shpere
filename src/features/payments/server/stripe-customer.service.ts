import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import {
  NotFoundError,
  ServiceUnavailableError,
} from "../../../core/http/errors";
import { describeError } from "../../../core/http/safe-error";
import * as stripeCustomerGateway from "./stripe-customer.gateway";
import {
  stripeCustomerRepository,
  type StripeCustomerRepository,
} from "./stripe-customer.repository";

export type StripeCustomerServiceDeps = {
  repository: Pick<
    StripeCustomerRepository,
    "findUserForCustomer" | "claimCustomerId"
  >;
  gateway: Pick<typeof stripeCustomerGateway, "createCustomer">;
};

export function createStripeCustomerService({
  repository,
  gateway,
}: StripeCustomerServiceDeps) {
  /** A Stripe failure is logged without data and the caller only sees a generic 503. */
  async function withStripe<T>(
    action: string,
    call: () => Promise<T>,
  ): Promise<T> {
    try {
      return await call();
    } catch (error) {
      console.error(
        `[payments] Stripe ${action} failed:`,
        describeError(error),
      );
      throw new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not available right now. Please try again.",
      );
    }
  }

  /**
   * The user's Stripe Customer id, created on the first call and reused after. Only the payment
   * services call this with the id they need; the id never goes into a response.
   *
   * Stripe is called OUTSIDE any database transaction. Two parallel first calls both reach
   * Stripe, but the idempotency key makes Stripe answer both with the same Customer, and the
   * conditional UPDATE lets only one of them write. The key is only a helper (Stripe forgets it
   * after about 24 hours); the UPDATE is the guard.
   */
  async function getOrCreateStripeCustomer(userId: string): Promise<string> {
    const user = await repository.findUserForCustomer(userId);
    if (!user) throw new NotFoundError("User not found");
    if (user.stripeCustomerId) return user.stripeCustomerId;

    const customerId = await withStripe("customer create", () =>
      gateway.createCustomer({
        userId,
        email: user.email,
        name: `${user.firstName} ${user.lastName}`.trim(),
        idempotencyKey: `customer:${userId}`,
      }),
    );

    if (await repository.claimCustomerId(userId, customerId)) return customerId;

    // Another request saved its id first: use that one.
    const winner = await repository.findUserForCustomer(userId);
    if (!winner?.stripeCustomerId) {
      throw new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not available right now. Please try again.",
      );
    }
    return winner.stripeCustomerId;
  }

  return {
    getOrCreateStripeCustomer,

    /**
     * The user's Customer id, or null when they have none yet. Never creates one: listing or
     * removing cards must not make a Customer for someone who has never saved a card.
     */
    async findStripeCustomerId(userId: string): Promise<string | null> {
      const user = await repository.findUserForCustomer(userId);
      return user?.stripeCustomerId ?? null;
    },

    /**
     * What the route calls: makes sure the signed-in user has a Customer and answers only that it
     * is ready. The user is the session's, never an id from the request.
     */
    async ensureCustomer(user: Pick<CurrentUser, "id">): Promise<void> {
      await getOrCreateStripeCustomer(user.id);
    },
  };
}

export type StripeCustomerService = ReturnType<
  typeof createStripeCustomerService
>;

export const stripeCustomerService = createStripeCustomerService({
  repository: stripeCustomerRepository,
  gateway: stripeCustomerGateway,
});
