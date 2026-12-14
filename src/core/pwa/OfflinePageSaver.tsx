"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { savePageForOffline } from "./save-page-for-offline";
import { isOfflinePagePath } from "./sw-routes";

/** Renders nothing. Offers the page the user is on to the service worker, so it can be saved. */
export function OfflinePageSaver() {
  const pathname = usePathname();
  const queryClient = useQueryClient();

  // Every time the user lands on a page.
  useEffect(() => {
    savePageForOffline(pathname);
  }, [pathname]);

  // The FIRST visit ever (or the first after the worker is installed). The worker is installed
  // while the page loads, and it only takes control of the page a moment later (about 2 seconds).
  // Until then it cannot hear "save me", and the page's own data requests do not pass through it,
  // so the very first page would never be saved. When control arrives, ask again, and request the
  // data on screen again so it passes through the worker and is saved too.
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !isOfflinePagePath(pathname)) return;

    const onControllerChange = () => {
      savePageForOffline(pathname);
      void queryClient.refetchQueries({ type: "active" });
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange,
    );
    return () =>
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
  }, [pathname, queryClient]);

  return null;
}
