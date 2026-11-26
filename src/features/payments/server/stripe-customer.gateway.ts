import "server-only";

import { stripe } from "./stripe.client";

type CreateCustomerInput = {
  userId: string;
  email: string;
  name: string;
  /** Same key on a retry = Stripe returns the first customer, not a second one. */
  idempotencyKey: string;
};

/**
 * Creates the buyer's Stripe Customer and returns only its id (`cus_...`). The id is the one
 * thing we keep; the rest of the Stripe object never leaves this file. `metadata.user_id` lets a
 * support lookup find the user from the Stripe side.
 */
export async function createCustomer(
  input: CreateCustomerInput,
): Promise<string> {
  const customer = await stripe.customers.create(
    {
      email: input.email,
      name: input.name,
      metadata: { user_id: input.userId },
    },
    { idempotencyKey: input.idempotencyKey },
  );
  return customer.id;
}
