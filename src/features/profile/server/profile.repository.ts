import "server-only";
import { eq } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  rolesTable,
  userProfilesTable,
  userRolesTable,
  usersTable,
} from "../../../db/schemas";

export const profileRepository = {
  /**
   * One person's own details: the account, their role and the optional `user_profiles` row.
   * Named columns only: never the whole users row (it holds the password hash and the Stripe
   * customer id). Both joins are left joins on purpose: an account created by an admin or an
   * organizer has no `user_profiles` row until its first save, and it must still be found (the
   * profile columns are then null). Null = no such user.
   */
  async findByUserId(userId: string) {
    const [row] = await db
      .select({
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        email: usersTable.email,
        emailVerifiedAt: usersTable.emailVerifiedAt,
        role: rolesTable.role,
        phone: userProfilesTable.phone,
        city: userProfilesTable.city,
        postalCode: userProfilesTable.postalCode,
        avatarUrl: userProfilesTable.avatarUrl,
      })
      .from(usersTable)
      .leftJoin(userProfilesTable, eq(userProfilesTable.userId, usersTable.id))
      .leftJoin(userRolesTable, eq(userRolesTable.userId, usersTable.id))
      .leftJoin(rolesTable, eq(rolesTable.id, userRolesTable.roleId))
      .where(eq(usersTable.id, userId))
      .limit(1);
    return row ?? null;
  },

  /**
   * Saves what changed, in ONE transaction: the names in `users` and the contact details in
   * `user_profiles`, both or neither. Only the keys that are set are written (an undefined one is
   * left alone, null clears it). The users row is always touched, so a missing account is found
   * here (returns false, nothing written) and `updated_at` moves on every save. The
   * `user_profiles` row may not exist (accounts made by an admin or organizer): the first save
   * creates it (upsert). The email, role and status are not parameters on purpose.
   */
  async updateProfile(
    userId: string,
    changes: {
      account: { firstName?: string; lastName?: string };
      details: {
        phone?: string | null;
        city?: string | null;
        postalCode?: string | null;
      };
    },
  ): Promise<boolean> {
    return db.transaction(async (tx) => {
      const [user] = await tx
        .update(usersTable)
        .set({ ...changes.account, updatedAt: new Date() })
        .where(eq(usersTable.id, userId))
        .returning({ id: usersTable.id });
      if (!user) return false;

      if (Object.values(changes.details).some((value) => value !== undefined)) {
        await tx
          .insert(userProfilesTable)
          .values({ userId, ...changes.details })
          .onConflictDoUpdate({
            target: userProfilesTable.userId,
            set: changes.details,
          });
      }
      return true;
    });
  },
};

export type ProfileRepository = typeof profileRepository;
