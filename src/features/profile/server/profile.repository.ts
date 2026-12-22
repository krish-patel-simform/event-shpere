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
};

export type ProfileRepository = typeof profileRepository;
