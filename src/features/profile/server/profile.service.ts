import "server-only";
import { cloudinaryClient } from "../../../core/cloudinary/cloudinary";
import { NotFoundError } from "../../../core/http/errors";
import { speakerService, type SpeakerService } from "../../speakers/server";
import type { ProfileDto, UpdateProfileBody } from "../schemas/profile.schemas";
import { AVATAR_TRANSFORMATION } from "./avatar-config";
import { toProfileDto } from "./profile.dto";
import {
  profileRepository,
  type ProfileRepository,
} from "./profile.repository";

export type ProfileServiceDeps = {
  profileRepository: Pick<
    ProfileRepository,
    "findByUserId" | "updateProfile" | "findAvatarPublicId"
  >;
  /** The public URL of a stored photo, or null when it cannot be built (Cloudinary not set up). */
  avatarUrlFor: (publicId: string) => string | null;
  /**
   * A speaker's name is also kept in the CMS (their speaker entry). The speakers feature owns that:
   * this is how a name changed here reaches it.
   */
  speakers: Pick<SpeakerService, "syncOwnNameToCms">;
};

// A factory with injected dependencies, so tests can pass fakes instead of the real DB.
export function createProfileService(deps: ProfileServiceDeps) {
  /** The photo as the page shows it: a URL built from the stored public id, or none. */
  function avatarUrl(publicId: string | null): string | null {
    return publicId ? deps.avatarUrlFor(publicId) : null;
  }

  /**
   * The signed-in person's own "Profile & settings" details. The caller passes the id from the
   * login (never from the request), so this can only ever read the caller's own rows. 404 if the
   * account is gone, or has no role (nobody can be signed in without one, so it cannot happen
   * for a real session; treating it as "not found" keeps `role` always set in the answer).
   */
  async function getMyProfile(userId: string): Promise<ProfileDto> {
    const row = await deps.profileRepository.findByUserId(userId);
    if (!row || row.role === null) throw new NotFoundError("Profile not found");
    return toProfileDto(
      { ...row, role: row.role },
      avatarUrl(row.avatarPublicId),
    );
  }

  return {
    getMyProfile,

    /**
     * Only the photo URL of the signed-in person (null = none), for the top bar. The id comes
     * from the login. An account that is gone has no photo, so this never throws: the caller is
     * already signed in.
     */
    async getMyAvatarUrl(userId: string): Promise<string | null> {
      const publicId = await deps.profileRepository.findAvatarPublicId(userId);
      return avatarUrl(publicId ?? null);
    },

    /**
     * Saves the fields the signed-in person sent (names, phone, city, postal code) and answers
     * their profile as it is now. The id comes from the login, so only the caller's own rows can
     * change. The body is already checked and cannot hold an email, role or status (the schema
     * is strict), and the repository has no parameter for them either: the email address can
     * never be changed through here. The two tables are written in one transaction.
     *
     * A changed NAME of a speaker is first sent to the CMS (their speaker entry holds a copy), and
     * only then saved in Postgres: if the CMS cannot be reached the save stops with a 503 and
     * nothing changed anywhere. If Postgres fails after that, saving the same form again brings
     * both in line (the CMS part sends nothing when the name is already right). Anyone who is not a
     * speaker, or whose name did not change, never touches the CMS.
     */
    async updateMyProfile(
      userId: string,
      body: UpdateProfileBody,
    ): Promise<ProfileDto> {
      const { firstName, lastName, phone, city, postalCode } = body;
      if (firstName !== undefined || lastName !== undefined) {
        await deps.speakers.syncOwnNameToCms(userId, { firstName, lastName });
      }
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

export const profileService = createProfileService({
  profileRepository,
  speakers: speakerService,
  avatarUrlFor: (publicId) =>
    cloudinaryClient.imageUrl(publicId, AVATAR_TRANSFORMATION),
});
