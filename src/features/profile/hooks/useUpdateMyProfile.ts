"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { authQueryKeys } from "../../auth";
import { invalidateSpeakerPages } from "../../speakers";
import { profileApiService } from "../api/profile-api.service";
import type { ProfileDto, UpdateProfileBody } from "../schemas/profile.schemas";
import { profileQueryKeys } from "./profile-cache";

/**
 * Saves the signed-in person's profile (PATCH /api/me/profile). The answer is the saved profile,
 * so the page shows it at once without asking again. The name also lives in the signed-in user
 * (GET /api/auth/me) that the top bar and the avatar read, so that one is read again: the new
 * name shows everywhere, not only on this page.
 *
 * A speaker has ONE name: this one is also the name on their speaker pages (the server keeps the
 * CMS copy in step). So when a name was saved, the speaker pages and the speaker's own edit form
 * read it again too. For anyone who is not a speaker that only marks unused data as out of date.
 */
export function useUpdateMyProfile() {
  const queryClient = useQueryClient();
  return useMutation<ProfileDto, ApiError, UpdateProfileBody>({
    // Called with the body only: React Query would also pass its own context as a 2nd argument.
    mutationFn: (body) => profileApiService.updateMyProfile(body),
    onSuccess: (saved, body) => {
      queryClient.setQueryData(profileQueryKeys.me, saved);
      if (body.firstName !== undefined || body.lastName !== undefined) {
        void invalidateSpeakerPages(queryClient);
      }
      // Not returned: the save is done, so the form must not wait for the /me refetch too.
      void queryClient.invalidateQueries({ queryKey: authQueryKeys.me });
    },
  });
}
