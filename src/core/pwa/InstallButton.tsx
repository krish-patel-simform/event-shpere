"use client";

import { Download, Share, SquarePlus } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, DialogBody, DialogFooter } from "../ui";
import { useInstallPrompt } from "./use-install-prompt";

/**
 * "Install app" for the top bar. It renders nothing when the app is already installed or the
 * browser cannot install it, so it never shows a button that does nothing.
 */
export function InstallButton({
  showLabel = false,
  className,
}: {
  /** Always show the "Install app" text. By default phones get the icon only (the top bar is crowded). */
  showLabel?: boolean;
  className?: string;
} = {}) {
  const { mode, install } = useInstallPrompt();
  const [iosHelpOpen, setIosHelpOpen] = useState(false);

  if (mode === "hidden") return null;

  return (
    <>
      <Button
        variant="secondary"
        title="Install EventSphere as an app"
        // Smaller than the default button so it fits the top bar next to the theme switch.
        className={className ?? "px-2.5 py-1.5"}
        onClick={() => {
          if (mode === "prompt") void install();
          else setIosHelpOpen(true);
        }}
      >
        <Download aria-hidden="true" className="size-4" />
        {/* Icon only on phones, where the top bar is crowded; screen readers still get the text. */}
        <span className={showLabel ? undefined : "sr-only sm:not-sr-only"}>
          Install app
        </span>
      </Button>

      {mode === "ios" && (
        <Dialog
          open={iosHelpOpen}
          onClose={() => setIosHelpOpen(false)}
          title="Install EventSphere"
        >
          <DialogBody>
            <p className="text-sm text-muted">
              On iPhone and iPad the app is added from the browser&apos;s Share
              menu:
            </p>
            <ol className="space-y-3 text-sm">
              <li className="flex items-center gap-3">
                <Share
                  aria-hidden="true"
                  className="size-5 shrink-0 text-brand"
                />
                <span>
                  Tap the <strong>Share</strong> button in the browser toolbar.
                </span>
              </li>
              <li className="flex items-center gap-3">
                <SquarePlus
                  aria-hidden="true"
                  className="size-5 shrink-0 text-brand"
                />
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-center gap-3">
                <Download
                  aria-hidden="true"
                  className="size-5 shrink-0 text-brand"
                />
                <span>
                  Tap <strong>Add</strong>. EventSphere opens from your home
                  screen like an app.
                </span>
              </li>
            </ol>
          </DialogBody>
          <DialogFooter>
            <Button onClick={() => setIosHelpOpen(false)}>Got it</Button>
          </DialogFooter>
        </Dialog>
      )}
    </>
  );
}
