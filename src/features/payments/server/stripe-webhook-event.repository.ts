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

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * The idempotency gate for the PAYMENT webhook: inserts the event id INSIDE the transaction that
 * also changes the payment, so either both happen or neither does. Returns true when the event is
 * new, false when it was already recorded (a repeated delivery, or two at the same moment: the
 * second insert waits for the first transaction and then finds the row). On false the caller
 * changes nothing and answers 2xx. If the transaction later fails, the insert is rolled back too,
 * so Stripe's retry is processed instead of being skipped.
 */
async function recordInTransaction(
  tx: DbTransaction,
  eventId: string,
  type: string,
): Promise<boolean> {
  const rows = await tx
    .insert(stripeWebhookEventsTable)
    .values({ id: eventId, type })
    .onConflictDoNothing({ target: stripeWebhookEventsTable.id })
    .returning({ id: stripeWebhookEventsTable.id });
  return rows.length > 0;
}

/**
 * Takes an event back out of the log. Only for ONE case: the payment webhook committed its change
 * but the refund call that had to follow it failed. Without this the retry Stripe sends would be
 * skipped as a duplicate and the refund would never be tried again; with it the retry runs, finds
 * the payment already marked and only repeats the refund (same idempotency key, so never twice).
 */
async function forget(eventId: string): Promise<void> {
  await db
    .delete(stripeWebhookEventsTable)
    .where(eq(stripeWebhookEventsTable.id, eventId));
}

export const stripeWebhookEventRepository = {
  hasProcessed,
  record,
  recordInTransaction,
  forget,
};

export type StripeWebhookEventRepository = typeof stripeWebhookEventRepository;
