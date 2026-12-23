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
        avatarPublicId: userProfilesTable.avatarPublicId,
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
   * The Cloudinary public id of one person's photo, nothing else. Undefined = no such user; null
   * = the user has no photo (or no `user_profiles` row yet). Used where only the photo is needed
   * (the signed-in user's top bar), so that read does not join the role and the account.
   */
  async findAvatarPublicId(userId: string): Promise<string | null | undefined> {
    const [row] = await db
      .select({ avatarPublicId: userProfilesTable.avatarPublicId })
      .from(usersTable)
      .leftJoin(userProfilesTable, eq(userProfilesTable.userId, usersTable.id))
      .where(eq(usersTable.id, userId))
      .limit(1);
    return row ? row.avatarPublicId : undefined;
  },

  /**
   * Points the person at a new photo (or at none: `null`) and answers which one it replaced, so the
   * caller can delete that image from Cloudinary afterwards. In ONE transaction that first locks
   * the account row: two photo changes by the same person take their turn, and each one sees the
   * photo the other one left, so no image is lost track of. The `user_profiles` row may not exist
   * yet (accounts made by an admin or organizer): this creates it. Null = no such user, nothing
   * written.
   */
  async replaceAvatarPublicId(
    userId: string,
    publicId: string | null,
  ): Promise<{ previous: string | null } | null> {
    return db.transaction(async (tx) => {
      const [user] = await tx
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.id, userId))
        .for("update");
      if (!user) return null;

      const [current] = await tx
        .select({ avatarPublicId: userProfilesTable.avatarPublicId })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, userId));

      await tx
        .insert(userProfilesTable)
        .values({ userId, avatarPublicId: publicId })
        .onConflictDoUpdate({
          target: userProfilesTable.userId,
          set: { avatarPublicId: publicId },
        });
      return { previous: current?.avatarPublicId ?? null };
    });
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
