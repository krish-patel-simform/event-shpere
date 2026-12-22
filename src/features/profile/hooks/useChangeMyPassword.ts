"use client";

import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { profileApiService } from "../api/profile-api.service";
import type {
  ChangePasswordBody,
  ChangePasswordResponseDto,
} from "../schemas/profile.schemas";

/**
 * Changes the signed-in person's password (PATCH /api/me/password). Nothing is cached and no query
 * is read again: the current sign-in stays valid. `changeMyPassword` resolves with how many other
 * sign-ins were ended, or throws an ApiError whose `fieldErrors` the form shows (a wrong current
 * password is a `currentPassword` field error).
 *
 * React Query keeps a mutation's variables (here: the typed passwords) in its mutation cache for
 * minutes after it finished. So the mutation is dropped at once (`gcTime: 0`) and reset when it
 * settles, and no password outlives the request.
 */
export function useChangeMyPassword() {
  const { mutateAsync, reset, isPending } = useMutation<
    ChangePasswordResponseDto,
    ApiError,
    ChangePasswordBody
  >({
    // Called with the body only: React Query would also pass its own context as a 2nd argument.
    mutationFn: (body) => profileApiService.changeMyPassword(body),
    gcTime: 0,
  });

  const changeMyPassword = useCallback(
    async (body: ChangePasswordBody) => {
      try {
        return await mutateAsync(body);
      } finally {
        reset();
      }
    },
    [mutateAsync, reset],
  );

  return { changeMyPassword, isPending };
}
