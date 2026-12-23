"use client";

import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { authQueryKeys } from "../../auth";
import { profileApiService } from "../api/profile-api.service";
import type { AvatarResponseDto } from "../schemas/profile.schemas";
import { profileQueryKeys } from "./profile-cache";
import type { ProfileDto } from "../schemas/profile.schemas";

/**
 * After the photo changed: the profile page shows the new one at once (no new request), and the
 * signed-in user (GET /api/auth/me) is read again, in the background, so the top bar shows it too.
 * That refetch is not waited for: the upload is done, so the button must not keep saying
 * "Uploading…" until a second request has finished.
 */
function photoChanged(
  queryClient: QueryClient,
  { avatarUrl }: AvatarResponseDto,
) {
  queryClient.setQueryData<ProfileDto>(profileQueryKeys.me, (profile) =>
    profile ? { ...profile, avatarUrl } : profile,
  );
  void queryClient.invalidateQueries({ queryKey: authQueryKeys.me });
}

/**
 * Uploads a new profile photo (POST /api/me/profile/avatar). Resolves with where it is now. A
 * photo that is refused (not an image, too big) or a Cloudinary outage comes back as an ApiError
 * with a message fit to show.
 */
export function useReplaceMyAvatar() {
  const queryClient = useQueryClient();
  return useMutation<AvatarResponseDto, ApiError, File>({
    // Called with the file only: React Query would also pass its own context as a 2nd argument.
    mutationFn: (file) => profileApiService.replaceMyAvatar(file),
    onSuccess: (saved) => photoChanged(queryClient, saved),
  });
}

/** Takes the profile photo away (DELETE /api/me/profile/avatar): initials are shown again. */
export function useRemoveMyAvatar() {
  const queryClient = useQueryClient();
  return useMutation<AvatarResponseDto, ApiError, void>({
    mutationFn: () => profileApiService.removeMyAvatar(),
    onSuccess: (saved) => photoChanged(queryClient, saved),
  });
}
