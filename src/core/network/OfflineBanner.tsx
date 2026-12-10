"use client";

import type { ReactNode } from "react";
import { Alert, cn } from "../ui";
import { useIsOffline } from "./use-is-offline";

/**
 * THE app-wide "you're offline" notice, shown on top of a page while the connection is down.
 * It never replaces the page (that is OfflineGuard's job, and only for a page with no data): it
 * only says why some things will not work.
 *
 * It reads {@link useIsOffline}, so it says the same as the disabled buttons below it. Inside the
 * signed-in shell that includes "the server cannot be reached while the browser still says
 * online". On screens with no shell (login, sign up) it is the browser's own flag.
 *
 * Mounted once per layout (the signed-in shell and the auth shell), not per page.
 */
export function OfflineBanner({
  className,
  children = "Showing the pages you have already opened. Anything else needs a connection.",
}: {
  className?: string;
  /** What still works. The default fits the signed-in app. */
  children?: ReactNode;
}) {
  const offline = useIsOffline();
  if (!offline) return null;
  return (
    <Alert tone="info" title="You're offline" className={cn(className)}>
      {children}
    </Alert>
  );
}
