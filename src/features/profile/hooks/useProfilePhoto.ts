"use client";

import { useHasPermission } from "@/src/features/auth";
import {
  useGetOwnSpeakerProfile,
  useUploadOwnSpeakerPhoto,
} from "@/src/features/speakers";
import type { ProfileDetails, ProfilePhoto } from "../types/profile";
import { useRemoveMyAvatar, useReplaceMyAvatar } from "./useUpdateMyAvatar";

/**
 * Which picture "Profile & settings" shows and what can be done with it, by what the person may do
 * (never by the role's name):
 * - PROFILE_PERSONAL_MANAGE (an attendee): their account photo, stored in Cloudinary, with upload,
 *   replace and remove;
 * - SPEAKER_MANAGE_OWN (a speaker): their public speaker photo, stored in the CMS and already
 *   handled by the speaker profile, with upload and replace. It is read from the speaker profile,
 *   which is only asked for when the person is a speaker;
 * - neither (an organizer, an admin): no photo.
 * The hooks it uses update the other screens that show the same photo.
 */
export function useProfilePhoto(
  profile: ProfileDetails | undefined,
): ProfilePhoto {
  const hasAccountPhoto = useHasPermission("PROFILE_PERSONAL_MANAGE");
  const hasSpeakerPhoto = useHasPermission("SPEAKER_MANAGE_OWN");

  const replaceAvatar = useReplaceMyAvatar();
  const removeAvatar = useRemoveMyAvatar();
  // Asked for only by a speaker (and not by an attendee who has an account photo of their own).
  const speakerProfile = useGetOwnSpeakerProfile({
    enabled: hasSpeakerPhoto && !hasAccountPhoto,
  });
  const uploadSpeakerPhoto = useUploadOwnSpeakerPhoto();

  if (hasAccountPhoto) {
    return {
      kind: "account",
      url: profile?.avatarUrl ?? null,
      upload: (file) => replaceAvatar.mutateAsync(file),
      remove: () => removeAvatar.mutateAsync(),
    };
  }
  if (hasSpeakerPhoto) {
    return {
      kind: "speaker",
      // While it loads, or when the CMS cannot be reached, the initials are shown, and the flags
      // tell the controls that "no url" does not mean "no photo".
      url: speakerProfile.data?.photo?.url ?? null,
      isLoading: speakerProfile.isLoading,
      isError: speakerProfile.isError,
      upload: (file) => uploadSpeakerPhoto.mutateAsync(file),
    };
  }
  return { kind: "none" };
}
