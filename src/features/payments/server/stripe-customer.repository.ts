import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import { usersTable } from "../../../db/schemas";

/** What the service needs to decide whether a Customer exists and to create one. */
export type UserForCustomer = {
  email: string;
  firstName: string;
  lastName: string;
  /** Null until the user's first payment or first saved card. */
  stripeCustomerId: string | null;
};

async function findUserForCustomer(
  userId: string,
): Promise<UserForCustomer | null> {
  const [row] = await db
    .select({
      email: usersTable.email,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      stripeCustomerId: usersTable.stripeCustomerId,
    })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  return row ?? null;
}

/**
 * Saves the Customer id only while the column is still empty. This is the real guard against two
 * parallel requests: exactly one UPDATE touches a row. Returns false when another request already
 * saved an id (the caller re-reads it).
 */
async function claimCustomerId(
  userId: string,
  stripeCustomerId: string,
): Promise<boolean> {
  const rows = await db
    .update(usersTable)
    .set({ stripeCustomerId })
    .where(and(eq(usersTable.id, userId), isNull(usersTable.stripeCustomerId)))
    .returning({ id: usersTable.id });
  return rows.length > 0;
}

export const stripeCustomerRepository = {
  findUserForCustomer,
  claimCustomerId,
};

export type StripeCustomerRepository = typeof stripeCustomerRepository;
