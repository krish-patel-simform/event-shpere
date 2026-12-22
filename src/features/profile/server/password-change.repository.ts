import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  authSessionsTable,
  authTokensTable,
  usersTable,
} from "../../../db/schemas";

/** What `db.transaction` hands to its callback: the same queries, inside the transaction. */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type ChangePasswordInput = {
  userId: string;
  /** The hash that was verified. The new one is saved only while this is still the stored one. */
  currentPasswordHash: string;
  newPasswordHash: string;
  /** The session the person is using now: it is the one sign-in that stays. */
  keepSessionId: string;
  now: Date;
  /**
   * Runs INSIDE the transaction, after the password was saved and the other sign-ins ended:
   * whatever it writes is committed or rolled back together with the new password (the service
   * uses it to write the "password changed" notification).
   */
  inTransaction?: (tx: DbTransaction) => Promise<void>;
};

export const passwordChangeRepository = {
  /**
   * The stored hash of an ACTIVE account, for checking the current password. Only the hash and
   * nothing else: it must never be returned by the API or logged. Null = no such active user, or
   * an account that has no password.
   */
  async findPasswordHash(userId: string): Promise<string | null> {
    const [row] = await db
      .select({ passwordHash: usersTable.passwordHash })
      .from(usersTable)
      .where(and(eq(usersTable.id, userId), eq(usersTable.status, "active")))
      .limit(1);
    return row?.passwordHash ?? null;
  },

  /**
   * Saves the new password and ends the person's OTHER sign-ins, in ONE transaction: all of it or
   * none of it.
   * - The hash is part of the WHERE (compare-and-swap): if the password was changed or reset since
   *   it was verified, nothing is written and this answers null, so two changes at once cannot
   *   both win with a password the person no longer holds.
   * - Every other session is revoked, so a stolen sign-in does not survive the change. The one in
   *   `keepSessionId` stays, so the person is not thrown out of the page they are on.
   * - Unused reset links are used up: a link emailed before the change must not work after it.
   * Answers how many other sign-ins were ended.
   */
  async changePassword(
    input: ChangePasswordInput,
  ): Promise<{ otherSessionsSignedOut: number } | null> {
    return db.transaction(async (tx) => {
      const [user] = await tx
        .update(usersTable)
        .set({ passwordHash: input.newPasswordHash })
        .where(
          and(
            eq(usersTable.id, input.userId),
            eq(usersTable.status, "active"),
            eq(usersTable.passwordHash, input.currentPasswordHash),
          ),
        )
        .returning({ id: usersTable.id });
      if (!user) return null;

      const ended = await tx
        .update(authSessionsTable)
        .set({ isRevoked: true })
        .where(
          and(
            eq(authSessionsTable.userId, input.userId),
            ne(authSessionsTable.id, input.keepSessionId),
            eq(authSessionsTable.isRevoked, false),
          ),
        )
        .returning({ id: authSessionsTable.id });

      await tx
        .update(authTokensTable)
        .set({ usedAt: input.now })
        .where(
          and(
            eq(authTokensTable.userId, input.userId),
            eq(authTokensTable.type, "password_reset"),
            isNull(authTokensTable.usedAt),
          ),
        );

      await input.inTransaction?.(tx);
      return { otherSessionsSignedOut: ended.length };
    });
  },
};

export type PasswordChangeRepository = typeof passwordChangeRepository;
