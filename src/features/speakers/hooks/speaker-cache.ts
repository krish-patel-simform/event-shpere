import type { QueryClient } from "@tanstack/react-query";
import { speakerQueryKeys } from "./useGetSpeakerList";

/**
 * After something about a speaker changed outside the speaker pages (their name, saved on
 * "Profile & settings"): the directory, the public speaker pages, their sessions and their own
 * edit form read it again. Pages that are not on screen are only marked as out of date.
 */
export function invalidateSpeakerPages(
  queryClient: QueryClient,
): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: speakerQueryKeys.all });
}
