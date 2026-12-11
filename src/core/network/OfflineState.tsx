import { WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { StateMessage } from "../ui";

export type OfflineReason =
  /** The browser is offline, or a request failed with no answer at all. */
  | "offline"
  /** A request has not answered for a long time: a weak connection, which still says "online". */
  | "slow";

const MESSAGES: Record<OfflineReason, { title: string; text: string }> = {
  offline: {
    title: "You're offline",
    text: "This page isn't saved on your device yet, so it can't open without a connection. Pages you have already visited stay available.",
  },
  slow: {
    title: "This is taking too long",
    text: "Your connection may be weak or offline. We're still trying, and the page will appear as soon as it loads.",
  },
};

/**
 * THE offline message, in one place. Used by the /offline page (app/offline/page.tsx, shown when a
 * page cannot be loaded) and by OfflineGuard (shown in place of a page that cannot load its data),
 * so the two always say the same thing. What differs is only the `action` under the text: a link
 * on the /offline page, "Try again" in OfflineGuard.
 *
 * Plain markup with no hooks, so a Server Component (the /offline page) can render it too.
 */
export function OfflineState({
  reason = "offline",
  subject,
  action,
}: {
  reason?: OfflineReason;
  /**
   * What cannot be shown ("agenda", "tickets"), for a person's own data that was never saved on this
   * device: it opens offline only after being opened once while online, so the message says that.
   */
  subject?: string;
  action?: ReactNode;
}) {
  const { title, text: generalText } = MESSAGES[reason];
  const text =
    reason === "offline" && subject
      ? `Nothing of your ${subject} is saved on this device yet. Open this page once while you're online and it will be available offline.`
      : generalText;
  return (
    // role="status": announced politely, without taking the focus.
    <div role="status">
      <StateMessage icon={WifiOff} title={title} text={text} action={action} />
    </div>
  );
}
