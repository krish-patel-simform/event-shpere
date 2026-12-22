"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { authQueryKeys } from "../../auth";
import { profileApiService } from "../api/profile-api.service";
import type { ProfileDto, UpdateProfileBody } from "../schemas/profile.schemas";
import { profileQueryKeys } from "./profile-cache";

/**
 * Saves the signed-in person's profile (PATCH /api/me/profile). The answer is the saved profile,
 * so the page shows it at once without asking again. The name also lives in the signed-in user
 * (GET /api/auth/me) that the top bar and the avatar read, so that one is read again: the new
 * name shows everywhere, not only on this page.
 */
export function useUpdateMyProfile() {
  const queryClient = useQueryClient();
  return useMutation<ProfileDto, ApiError, UpdateProfileBody>({
    // Called with the body only: React Query would also pass its own context as a 2nd argument.
    mutationFn: (body) => profileApiService.updateMyProfile(body),
    onSuccess: (saved) => {
      queryClient.setQueryData(profileQueryKeys.me, saved);
      return queryClient.invalidateQueries({ queryKey: authQueryKeys.me });
    },
  });
}
