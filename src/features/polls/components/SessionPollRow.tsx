import { ChevronRight } from "lucide-react";
import { formatCount } from "@/src/core/format/format-number";
import { Badge } from "@/src/core/ui";
import type { PollDto } from "../schemas/poll.schemas";
import { participation, pollTimeline } from "../utils/session-polls";
import { PollStatusBadge } from "./PollStatusBadge";

const TYPE_LABEL: Record<PollDto["type"], string> = {
  single_choice: "Single choice",
  multiple_choice: "Multiple choice",
};

/**
 * One poll in the session's Polls list: status, question and one line of numbers. The whole row
 * opens the poll's detail, where the options, the results and the actions are, so the list stays
 * short however many polls the session has.
 */
export function SessionPollRow({
  poll,
  timeZone,
  roomSize,
  onOpen,
}: {
  poll: PollDto;
  timeZone: string;
  roomSize?: number;
  onOpen: () => void;
}) {
  const voters = poll.results?.voters ?? 0;
  const share = participation(voters, roomSize);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-4 rounded-lg border border-line bg-surface p-4 text-left hover:bg-surface-subtle"
    >
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex flex-wrap items-center gap-2">
          <PollStatusBadge status={poll.status} />
          <Badge tone="neutral">{TYPE_LABEL[poll.type]}</Badge>
          <span className="text-sm text-muted">
            {pollTimeline(poll, timeZone)}
          </span>
        </span>
        <span className="block font-semibold">{poll.question}</span>
        <span className="block text-sm text-muted">
          {poll.status === "draft"
            ? `${poll.options.length} options`
            : `${formatCount(voters)} ${voters === 1 ? "vote" : "votes"}${
                share !== null && roomSize
                  ? ` · ${share}% of the ${formatCount(roomSize)} people in the room`
                  : ""
              }`}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
    </button>
  );
}
