import "server-only";
import { and, asc, count, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  organizerPayoutAccountsTable,
  organizerProfilesTable,
  paymentsTable,
  usersTable,
  type OrganizerPayoutAccount,
} from "../../../db/schemas";
import type { PayoutAccountSnapshot } from "./payout-account.mapper";

const payoutTable = organizerPayoutAccountsTable;

/** The organizer behind a logged-in user: who may connect Stripe, and where to send the email. */
export type OrganizerForOnboarding = {
  organizerId: string;
  organizationName: string;
  email: string;
  /** Null until an admin verifies the organizer. */
  verifiedAt: Date | null;
};

/** One verified organizer for the admin list; the account columns are null/false until started. */
export type PayoutAccountListRow = {
  organizerId: string;
  organizationName: string;
  firstName: string;
  lastName: string;
  email: string;
  /** The FULL id: the DTO masks it, it never leaves the server as is. */
  stripeAccountId: string | null;
  detailsSubmitted: boolean;
  transfersEnabled: boolean;
  payoutsEnabled: boolean;
  disabledReason: string | null;
  disconnectedAt: Date | null;
};

async function findOrganizerForOnboarding(
  userId: string,
): Promise<OrganizerForOnboarding | null> {
  const [row] = await db
    .select({
      organizerId: organizerProfilesTable.id,
      organizationName: organizerProfilesTable.organizationName,
      email: usersTable.email,
      verifiedAt: organizerProfilesTable.verifiedAt,
    })
    .from(organizerProfilesTable)
    .innerJoin(usersTable, eq(usersTable.id, organizerProfilesTable.userId))
    .where(eq(organizerProfilesTable.userId, userId))
    .limit(1);
  return row ?? null;
}

/**
 * Whether a buyer is paying this organizer right now: a `pending` payment whose hold has not run
 * out. Such a buyer may already hold a PaymentIntent whose money goes to the organizer's current
 * account, so that account must not be closed or paused under them. Uses the
 * `(organizer_id, status)` index of `payments`.
 */
async function hasPaymentsInFlight(
  organizerId: string,
  at: Date,
): Promise<boolean> {
  const [row] = await db
    .select({ id: paymentsTable.id })
    .from(paymentsTable)
    .where(
      and(
        eq(paymentsTable.organizerId, organizerId),
        eq(paymentsTable.status, "pending"),
        gt(paymentsTable.expiresAt, at),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * The organizer's OPEN account (closed_at is null): the one that counts. Closed accounts stay in
 * the table as history and are never returned here. At most one exists (unique partial index).
 */
async function findByOrganizerId(
  organizerId: string,
): Promise<OrganizerPayoutAccount | null> {
  const [row] = await db
    .select()
    .from(payoutTable)
    .where(
      and(
        eq(payoutTable.organizerId, organizerId),
        isNull(payoutTable.closedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** How many accounts (open and closed) the organizer has had: makes each new Stripe account's idempotency key different. */
async function countByOrganizerId(organizerId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(payoutTable)
    .where(eq(payoutTable.organizerId, organizerId));
  return row?.total ?? 0;
}

/** Pauses (true) or resumes (false) an account: sets or clears disconnected_at. Returns the row. */
async function setPaused(
  id: string,
  paused: boolean,
): Promise<OrganizerPayoutAccount | null> {
  const [row] = await db
    .update(payoutTable)
    .set({ disconnectedAt: paused ? sql`now()` : null })
    .where(and(eq(payoutTable.id, id), isNull(payoutTable.closedAt)))
    .returning();
  return row ?? null;
}

/** Closes an account for good (closed_at once; a repeat keeps the first time). */
async function markClosed(id: string): Promise<void> {
  await db
    .update(payoutTable)
    .set({ closedAt: sql`coalesce(${payoutTable.closedAt}, now())` })
    .where(eq(payoutTable.id, id));
}

async function findByStripeAccountId(
  stripeAccountId: string,
): Promise<OrganizerPayoutAccount | null> {
  const [row] = await db
    .select()
    .from(payoutTable)
    .where(eq(payoutTable.stripeAccountId, stripeAccountId))
    .limit(1);
  return row ?? null;
}

/**
 * Saves the organizer's Stripe account once. Two requests at the same time both reach Stripe with
 * the same idempotency key (so the same acct_) and both insert; the unique organizer_id makes the
 * loser do nothing, and it gets the winner's row back instead of an error.
 */
async function insertIfAbsent(input: {
  organizerId: string;
  stripeAccountId: string;
}): Promise<OrganizerPayoutAccount> {
  const [inserted] = await db
    .insert(payoutTable)
    .values(input)
    .onConflictDoNothing({
      target: payoutTable.organizerId,
      // The unique index only covers open rows, so the conflict target must say so too.
      where: isNull(payoutTable.closedAt),
    })
    .returning();
  if (inserted) return inserted;

  const existing = await findByOrganizerId(input.organizerId);
  if (!existing) {
    // Conflict on organizer_id but no row: it was deleted between the two statements.
    throw new Error("Payout account vanished while being inserted");
  }
  return existing;
}

/**
 * Copies Stripe's current state into the row. `disconnected_at` is set once, the first time the
 * account is seen closed (a repeated webhook must not move it). Returns false when no row has this
 * account id (null), so a webhook for an unknown account is ignored, not a crash.
 */
async function updateFlags(
  stripeAccountId: string,
  snapshot: PayoutAccountSnapshot,
): Promise<OrganizerPayoutAccount | null> {
  const [row] = await db
    .update(payoutTable)
    .set({
      transfersEnabled: snapshot.transfersEnabled,
      payoutsEnabled: snapshot.payoutsEnabled,
      detailsSubmitted: snapshot.detailsSubmitted,
      disabledReason: snapshot.disabledReason,
      ...(snapshot.closed
        ? { closedAt: sql`coalesce(${payoutTable.closedAt}, now())` }
        : {}),
    })
    .where(eq(payoutTable.stripeAccountId, stripeAccountId))
    .returning();
  return row ?? null;
}

/**
 * Every verified organizer, with their payout account if they started one (LEFT JOIN, so
 * organizers who never started still appear as "Not started"). Unpaged: organizers are few.
 */
async function listForAdmin(): Promise<PayoutAccountListRow[]> {
  const rows = await db
    .select({
      organizerId: organizerProfilesTable.id,
      organizationName: organizerProfilesTable.organizationName,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      email: usersTable.email,
      stripeAccountId: payoutTable.stripeAccountId,
      detailsSubmitted: payoutTable.detailsSubmitted,
      transfersEnabled: payoutTable.transfersEnabled,
      payoutsEnabled: payoutTable.payoutsEnabled,
      disabledReason: payoutTable.disabledReason,
      disconnectedAt: payoutTable.disconnectedAt,
    })
    .from(organizerProfilesTable)
    .innerJoin(usersTable, eq(usersTable.id, organizerProfilesTable.userId))
    .leftJoin(
      payoutTable,
      // Only the open account: a closed one is history, not the organizer's current state.
      and(
        eq(payoutTable.organizerId, organizerProfilesTable.id),
        isNull(payoutTable.closedAt),
      ),
    )
    .where(isNotNull(organizerProfilesTable.verifiedAt))
    .orderBy(asc(organizerProfilesTable.organizationName));

  // The LEFT JOIN makes the account booleans nullable: no account means all off.
  return rows.map((row) => ({
    ...row,
    detailsSubmitted: row.detailsSubmitted ?? false,
    transfersEnabled: row.transfersEnabled ?? false,
    payoutsEnabled: row.payoutsEnabled ?? false,
  }));
}

export const payoutAccountRepository = {
  findOrganizerForOnboarding,
  hasPaymentsInFlight,
  findByOrganizerId,
  countByOrganizerId,
  findByStripeAccountId,
  insertIfAbsent,
  setPaused,
  markClosed,
  updateFlags,
  listForAdmin,
};

export type PayoutAccountRepository = typeof payoutAccountRepository;
