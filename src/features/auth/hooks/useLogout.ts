"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { wipePersonalData } from "../../../core/pwa/personal-persistence";
import { detachThisPushDevice } from "../../../core/pwa/push-device";
import { authApiService } from "../api/auth-api.service";

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, void>({
    mutationFn: async () => {
      // BEFORE the session ends (afterwards the server would answer 401): stop pushes reaching
      // this browser and drop its device, so the next person to use the browser never gets this
      // person's notifications. Never throws and never waits long: the logout always goes ahead.
      await detachThisPushDevice();
      await authApiService.logout();
    },
    // Drop everything of this user: what is in memory (the `me` data and any account data) AND what
    // the device kept for offline use (agenda, tickets, who they are), so the next person to log in
    // on this browser never sees it. Waited for: the logout counts as done, and the app moves on to
    // the login screen, only after the stored copy is gone.
    onSuccess: () => wipePersonalData({ queryClient }),
  });
}
