"use client";

import { useEffect } from "react";
import { recordRecentEvent } from "@/src/core/pwa/recently-viewed";

/**
 * Remembers an event the user has opened, for the "recently viewed" list on the /offline page.
 * Pass nothing while the event is loading or failed: only an event that really loaded is listed.
 */
export function useRecordRecentEvent(
  event: { slug: string; title: string } | undefined,
) {
  const slug = event?.slug;
  const title = event?.title;
  useEffect(() => {
    if (slug && title) recordRecentEvent({ slug, title });
  }, [slug, title]);
}
