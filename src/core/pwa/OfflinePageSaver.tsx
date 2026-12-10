"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { savePageForOffline } from "./save-page-for-offline";

/** Renders nothing. Every time the user lands on a page, offers it to the service worker. */
export function OfflinePageSaver() {
  const pathname = usePathname();

  useEffect(() => {
    savePageForOffline(pathname);
  }, [pathname]);

  return null;
}
