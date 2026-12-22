"use client";

import { useQuery } from "@tanstack/react-query";
import { speakersApiService } from "../api/speakers-api.service";
import { speakerQueryKeys } from "./useGetSpeakerList";

/**
 * Gets the logged-in speaker's own profile, as the values of the "Edit my profile" form.
 * `enabled: false` asks for nothing: for a page shared with people who are not speakers (the
 * profile page reads the speaker's photo from here, only for a speaker).
 */
export function useGetOwnSpeakerProfile({
  enabled = true,
}: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: speakerQueryKeys.own,
    queryFn: () => speakersApiService.getOwnProfile(),
    enabled,
    // The form copies these values once when it opens, so coming back to the page must load them
    // again (skeleton) instead of editing a cached copy.
    gcTime: 0,
  });
}
