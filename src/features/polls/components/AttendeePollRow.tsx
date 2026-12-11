import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatTime } from "@/src/core/format/format-india";
import { Badge } from "@/src/core/ui";
import type { PollDto } from "../schemas/poll.schemas";
import { attendeePollHref } from "../routes";
import { pollVoteState } from "../utils/live-polls";
import { PollStatusBadge } from "./PollStatusBadge";

const TYPE_LABEL: Record<PollDto["type"], string> = {
  single_choice: "Single choice",
  multiple_choice: "Multiple choice",
};

/**
 * One poll in the attendee's list: a row that says what it is and where you stand (to vote,
 * voted, missed), and opens the poll's own page. Options, the answer box and the results are on
 * that page, not here, so the list stays short however many polls there are.
 */
export function AttendeePollRow({ poll }: { poll: PollDto }) {
  const state = pollVoteState(poll);
  const open = poll.status === "open";
  const when =
    open && poll.openedAt
      ? // On an open poll `closedAt` is the planned closing time.
        `Opened ${formatTime(poll.openedAt)}${poll.closedAt ? ` · closes ${formatTime(poll.closedAt)}` : ""}`
      : poll.closedAt
        ? `Closed ${formatTime(poll.closedAt)}`
        : null;

  return (
    <Link
      href={attendeePollHref(poll.id)}
      className="flex items-center gap-4 rounded-lg border border-line bg-surface p-4 hover:bg-surface-subtle"
    >
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex flex-wrap items-center gap-2">
          <PollStatusBadge status={poll.status} />
          {state === "to-vote" && <Badge tone="success">To vote</Badge>}
          {state === "voted" && <Badge tone="brand">You voted</Badge>}
          {state === "missed" && <Badge tone="neutral">You didn’t vote</Badge>}
        </span>
        <span className="block font-semibold">{poll.question}</span>
        <span className="block text-sm text-muted">
          {TYPE_LABEL[poll.type]}
          {when ? ` · ${when}` : ""}
        </span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-link">
        {state === "to-vote" ? "Vote" : "View"}
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
    </Link>
  );
}
