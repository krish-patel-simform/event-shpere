"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { wipePersonalData } from "../../../core/pwa/personal-persistence";
import { authApiService } from "../api/auth-api.service";
import type { AuthUserDto, LoginBody } from "../schemas/auth.schemas";

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation<AuthUserDto, ApiError, LoginBody>({
    mutationFn: authApiService.login,
    // A new session starts: forget anything kept for a previous one, in memory (e.g. an old `me`,
    // or the 401 a visitor got before logging in) AND on the device (the agenda and tickets of
    // whoever was signed in before, whose session may have simply expired). Whoever logs in finds
    // nothing of them; their own data is kept again as they use the app.
    onSuccess: () =>
      wipePersonalData({ queryClient, resetPublicLists: "ifHadData" }),
  });
}
