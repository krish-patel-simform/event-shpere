"use client";

import { Alert, Button } from "../ui";
import { useUpdateAvailable } from "./useUpdateAvailable";

/**
 * "A new version is available": a small bar at the bottom, shown only when a new version of the app
 * is installed and ready. It never reloads by itself (a reload in the middle of a form or a checkout
 * would lose the person's work): "Refresh" does it when THEY choose, "Later" hides it until the next
 * new version. Renders nothing when there is no worker (`pnpm dev`) or no update.
 */
export function UpdatePrompt() {
  const { updateReady, takenOver, isApplying, applyUpdate, dismiss } =
    useUpdateAvailable();

  if (!updateReady) return null;

  return (
    <div className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 sm:left-auto sm:right-4 sm:max-w-sm">
      {/* Alert (info) is role="status": announced politely, without taking the focus. */}
      <Alert
        tone="info"
        title="A new version is available"
        className="bg-surface shadow-lg"
      >
        {takenOver
          ? "EventSphere was updated in another tab. Refresh to use the new version here too."
          : "Refresh to get the latest changes. Your open work is not touched until you do."}
        <div className="mt-3 flex gap-2">
          <Button onClick={applyUpdate} isPending={isApplying}>
            Refresh
          </Button>
          <Button variant="secondary" onClick={dismiss} disabled={isApplying}>
            Later
          </Button>
        </div>
      </Alert>
    </div>
  );
}
