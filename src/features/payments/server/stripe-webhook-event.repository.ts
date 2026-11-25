import "server-only";
import { eq } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import { stripeWebhookEventsTable } from "../../../db/schemas";

/** Has this Stripe event id been processed already? (Stripe delivers at least once.) */
async function hasProcessed(eventId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: stripeWebhookEventsTable.id })
    .from(stripeWebhookEventsTable)
    .where(eq(stripeWebhookEventsTable.id, eventId))
    .limit(1);
  return row !== undefined;
}

/**
 * Remembers that an event was processed. A second delivery (or two at the same moment) inserts
 * nothing and is not an error: the primary key makes "record" safe to repeat.
 */
async function record(eventId: string, type: string): Promise<void> {
  await db
    .insert(stripeWebhookEventsTable)
    .values({ id: eventId, type })
    .onConflictDoNothing({ target: stripeWebhookEventsTable.id });
}

export const stripeWebhookEventRepository = { hasProcessed, record };

export type StripeWebhookEventRepository = typeof stripeWebhookEventRepository;
