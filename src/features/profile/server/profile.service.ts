import "server-only";
import { NotFoundError } from "../../../core/http/errors";
import type { ProfileDto } from "../schemas/profile.schemas";
import { toProfileDto } from "./profile.dto";
import {
  profileRepository,
  type ProfileRepository,
} from "./profile.repository";

export type ProfileServiceDeps = {
  profileRepository: Pick<ProfileRepository, "findByUserId">;
};

// A factory with injected dependencies, so tests can pass fakes instead of the real DB.
export function createProfileService(deps: ProfileServiceDeps) {
  return {
    /**
     * The signed-in person's own "Profile & settings" details. The caller passes the id from the
     * login (never from the request), so this can only ever read the caller's own rows. 404 if the
     * account is gone, or has no role (nobody can be signed in without one, so it cannot happen
     * for a real session; treating it as "not found" keeps `role` always set in the answer).
     */
    async getMyProfile(userId: string): Promise<ProfileDto> {
      const row = await deps.profileRepository.findByUserId(userId);
      if (!row || row.role === null)
        throw new NotFoundError("Profile not found");
      return toProfileDto({ ...row, role: row.role });
    },
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;

export const profileService = createProfileService({ profileRepository });
