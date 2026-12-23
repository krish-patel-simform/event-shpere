"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { profileApiService } from "../api/profile-api.service";
import type { ProfileDto } from "../schemas/profile.schemas";
import { profileQueryKeys } from "./profile-cache";

/**
 * The signed-in person's own details for "Profile & settings". It is `isPending` until the answer
 * arrives, so the page shows its skeleton (no `placeholderData` on purpose: never someone else's or
 * an older copy). Not kept on the device: it holds the email and the phone number.
 */
export function useGetMyProfile() {
  return useQuery<ProfileDto, ApiError>({
    queryKey: profileQueryKeys.me,
    queryFn: profileApiService.getMyProfile,
  });
}
