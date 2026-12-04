import { Check } from "lucide-react";
import { formatCount } from "@/src/core/format/format-number";
import { Badge } from "@/src/core/ui";
import type { PollDto } from "../schemas/poll.schemas";

/**
 * The results of one poll as a bar per option, with the share and the votes written next to the
 * bar (the bar alone says nothing to a screen reader). The options this person picked carry a
 * "Your vote" tag. Needs `poll.results`: the caller decides whether this person may see them.
 */
export function PollOptionBars({ poll }: { poll: PollDto }) {
  const rows = poll.results?.options ?? [];
  const voters = poll.results?.voters ?? 0;

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {rows.map((row) => {
          const mine = poll.myVote.includes(row.optionId);
          return (
            <li key={row.optionId} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="flex items-center gap-2 font-medium">
                  {row.label}
                  {mine && (
                    <Badge tone="brand">
                      <Check aria-hidden="true" className="size-3" />
                      Your vote
                    </Badge>
                  )}
                </span>
                <span className="text-sm tabular-nums text-muted">
                  {row.percent}% · {formatCount(row.votes)}
                  <span className="sr-only"> votes</span>
                </span>
              </div>
              <div
                aria-hidden="true"
                className="h-2.5 overflow-hidden rounded-full bg-surface-subtle"
              >
                <div
                  className={
                    mine
                      ? "h-full rounded-full bg-brand"
                      : "h-full rounded-full bg-brand/45"
                  }
                  style={{ width: `${row.percent}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted">
        {formatCount(voters)} {voters === 1 ? "person" : "people"} voted
        {poll.type === "multiple_choice"
          ? " · shares add up to more than 100%"
          : " · one answer each"}
      </p>
    </div>
  );
}
