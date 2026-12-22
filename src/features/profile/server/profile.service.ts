import "server-only";
import { NotFoundError } from "../../../core/http/errors";
import type { ProfileDto, UpdateProfileBody } from "../schemas/profile.schemas";
import { toProfileDto } from "./profile.dto";
import {
  profileRepository,
  type ProfileRepository,
} from "./profile.repository";

export type ProfileServiceDeps = {
  profileRepository: Pick<ProfileRepository, "findByUserId" | "updateProfile">;
};

// A factory with injected dependencies, so tests can pass fakes instead of the real DB.
export function createProfileService(deps: ProfileServiceDeps) {
  /**
   * The signed-in person's own "Profile & settings" details. The caller passes the id from the
   * login (never from the request), so this can only ever read the caller's own rows. 404 if the
   * account is gone, or has no role (nobody can be signed in without one, so it cannot happen
   * for a real session; treating it as "not found" keeps `role` always set in the answer).
   */
  async function getMyProfile(userId: string): Promise<ProfileDto> {
    const row = await deps.profileRepository.findByUserId(userId);
    if (!row || row.role === null) throw new NotFoundError("Profile not found");
    return toProfileDto({ ...row, role: row.role });
  }

  return {
    getMyProfile,

    /**
     * Saves the fields the signed-in person sent (names, phone, city, postal code) and answers
     * their profile as it is now. The id comes from the login, so only the caller's own rows can
     * change. The body is already checked and cannot hold an email, role or status (the schema
     * is strict), and the repository has no parameter for them either: the email address can
     * never be changed through here. The two tables are written in one transaction.
     */
    async updateMyProfile(
      userId: string,
      body: UpdateProfileBody,
    ): Promise<ProfileDto> {
      const { firstName, lastName, phone, city, postalCode } = body;
      const saved = await deps.profileRepository.updateProfile(userId, {
        account: { firstName, lastName },
        details: { phone, city, postalCode },
      });
      if (!saved) throw new NotFoundError("Profile not found");
      return getMyProfile(userId);
    },
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;

export const profileService = createProfileService({ profileRepository });
