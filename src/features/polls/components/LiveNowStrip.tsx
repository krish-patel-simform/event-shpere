import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatCount } from "@/src/core/format/format-number";
import { Badge } from "@/src/core/ui";
import { overviewSessionHref } from "../routes";
import type {
  OverviewEvent,
  OverviewRole,
  OverviewSession,
} from "../types/polls-overview.types";
import { liveNow, pollsBreakdown } from "../utils/polls-overview";
import { PollStatusBadge } from "./PollStatusBadge";

/**
 * The sessions running right now, each with whether a poll is open in it. One card per session and
 * one link to that session's Polls tab: the numbers here are only a hint, the poll itself (its
 * options and results) is on the tab. Nothing is drawn when no session is live.
 */
export function LiveNowStrip({
  events,
  role,
}: {
  events: readonly OverviewEvent[];
  role: OverviewRole;
}) {
  const live = liveNow(events);
  if (live.length === 0) return null;

  return (
    <section aria-labelledby="live-now-title" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="live-now-title" className="text-lg font-semibold">
          Live now
        </h2>
        <span className="text-sm text-muted">
          {live.length === 1
            ? "1 session running"
            : `${live.length} sessions running`}
        </span>
      </div>
      <ul className="grid gap-3 lg:grid-cols-3">
        {live.map(({ event, session }) => (
          <li key={session.id}>
            <LiveSessionCard
              session={session}
              href={overviewSessionHref(role, event.id, session.id)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function LiveSessionCard({
  session,
  href,
}: {
  session: OverviewSession;
  href: string;
}) {
  const open = session.openPoll;
  const draftReady = session.polls.draft > 0;
  const others = pollsBreakdown({ ...session.polls, open: 0 });

  return (
    <Link
      href={href}
      className="flex h-full flex-col gap-3 rounded-lg border border-line bg-surface p-4 hover:bg-surface-subtle"
    >
      <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <Badge tone="success">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-success motion-safe:animate-pulse"
          />
          Live
        </Badge>
        {session.whenLabel} · {session.place}
      </span>
      <span className="block">
        <span className="block font-semibold">{session.title}</span>
        <span className="block text-sm text-muted">{session.speakers}</span>
      </span>

      <span className="mt-auto block space-y-1.5 rounded-md bg-surface-subtle p-3 text-sm">
        {open ? (
          <>
            <span className="flex flex-wrap items-center gap-2">
              <PollStatusBadge status="open" />
              <span className="text-muted">{open.openedLabel}</span>
            </span>
            <span className="block font-medium">{open.question}</span>
            <span className="block text-muted">
              {formatCount(open.votes)} votes
              {session.roomSize
                ? ` · ${Math.min(100, Math.round((open.votes / session.roomSize) * 100))}% of the ${formatCount(session.roomSize)} in the room`
                : ""}
            </span>
          </>
        ) : (
          <>
            <span className="block font-medium">No poll is open</span>
            <span className="block text-muted">{others ?? "No polls yet"}</span>
          </>
        )}
      </span>

      <span className="flex items-center justify-between text-sm font-semibold text-link">
        {open
          ? "View live results"
          : draftReady
            ? "Open a poll"
            : "Manage polls"}
        <ChevronRight aria-hidden="true" className="size-4" />
      </span>
    </Link>
  );
}
