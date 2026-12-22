import "server-only";
import type { RoleName } from "../../../db/schemas";
import type { ProfileDto } from "../schemas/profile.schemas";

// One person as the repository returns them (the verified time as a Date, a role that can only be
// null for an account nobody could have logged in to).
export type ProfileRow = {
  firstName: string;
  lastName: string;
  email: string;
  emailVerifiedAt: Date | null;
  role: RoleName;
  phone: string | null;
  city: string | null;
  postalCode: string | null;
  avatarUrl: string | null;
};

// Picks fields one by one: a column added to the query later never leaves by accident.
export function toProfileDto(row: ProfileRow): ProfileDto {
  return {
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    // The page needs yes/no, not when.
    emailVerified: row.emailVerifiedAt !== null,
    role: row.role,
    phone: row.phone,
    city: row.city,
    postalCode: row.postalCode,
    avatarUrl: row.avatarUrl,
  };
}
