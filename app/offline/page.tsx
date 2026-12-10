import { WifiOff } from "lucide-react";
import type { Metadata } from "next";
import { StateMessage } from "@/src/core/ui";

export const metadata: Metadata = { title: "You're offline" };

// The service worker (app/sw.ts) shows this page when a navigation fails because there is no
// connection. It is precached, so it opens offline. It is outside the (app) group on purpose: no
// signed-in shell, no /api/auth/me request (that would fail offline too).
//
// It offers NOTHING to click, on purpose: no link and no button. This page is not a place the
// app's router knows (the worker shows it at the address the user asked for), so any link here
// could only leave it by loading a page again, and the user did not ask for that.
// TODO(PWA-2, Phase 5): show the recently viewed events here (read-only text, no links).
export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <StateMessage
        icon={WifiOff}
        title="You're offline"
        text="This page isn't saved on your device yet, so it can't open without a connection. Pages you have already visited stay available."
      />
    </main>
  );
}
