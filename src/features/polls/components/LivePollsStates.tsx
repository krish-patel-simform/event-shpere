import { Vote } from "lucide-react";
import { StateMessage } from "@/src/core/ui";
import type { MyPollStatus } from "../schemas/my-polls.schemas";

/** The attendee has no polls in this tab: none live right now, or none finished yet. */
export function LivePollsEmpty({ status }: { status: MyPollStatus }) {
  return status === "open" ? (
    <StateMessage
      icon={Vote}
      title="No live polls right now"
      text="When a speaker opens a poll in a session you booked, it appears here."
    />
  ) : (
    <StateMessage
      icon={Vote}
      title="No closed polls yet"
      text="Polls that have ended in the sessions you booked appear here."
    />
  );
}

/** What the list looks like while it loads: a few grey cards in the shape of an event's polls. */
export function LivePollsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading polls"
      className="animate-pulse space-y-5 motion-reduce:animate-none"
    >
      {[0, 1].map((card) => (
        <div
          key={card}
          className="space-y-4 rounded-lg border border-line bg-surface p-5"
        >
          <div className="flex items-center gap-4">
            <div className="size-14 rounded-md bg-surface-subtle" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/2 rounded bg-surface-subtle" />
              <div className="h-3 w-1/3 rounded bg-surface-subtle" />
            </div>
          </div>
          <div className="h-16 rounded-lg bg-surface-subtle" />
          <div className="h-16 rounded-lg bg-surface-subtle" />
        </div>
      ))}
    </div>
  );
}
