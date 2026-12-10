import { WifiOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonStyles, StateMessage } from "@/src/core/ui";

export const metadata: Metadata = { title: "You're offline" };

// The service worker (app/sw.ts) shows this page when a navigation fails because there is no
// connection. It is precached, so it opens offline. It is outside the (app) group on purpose: no
// signed-in shell, no /api/auth/me request (that would fail offline too).
// TODO(PWA-2, Phase 5): list the recently viewed events here, and react when the connection returns.
export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <StateMessage
        icon={WifiOff}
        title="You're offline"
        text="This page isn't saved on your device yet, so it can't open without a connection. Pages you have already visited stay available."
        action={
          <Link
            href="/events"
            className={buttonStyles({ variant: "secondary" })}
          >
            Browse events
          </Link>
        }
      />
    </main>
  );
}
