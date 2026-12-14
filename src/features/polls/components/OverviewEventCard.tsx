import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatCount } from "@/src/core/format/format-number";
import { Badge } from "@/src/core/ui";
import { overviewSessionHref } from "../routes";
import type {
  OverviewEvent,
  OverviewRole,
  OverviewSession,
  OverviewStatus,
} from "../types/polls-overview.types";
import {
  overviewTotals,
  pollsBreakdown,
  pollsHeadline,
} from "../utils/polls-overview";

const STATUS_BADGE: Record<
  OverviewStatus,
  { label: string; tone: "success" | "brand" | "neutral" }
> = {
  live: { label: "Live now", tone: "success" },
  upcoming: { label: "Upcoming", tone: "brand" },
  ended: { label: "Ended", tone: "neutral" },
};

/**
 * One event with its sessions, one compact row per session. A row says how many polls the session
 * has and what they collected, and opens the session's Polls tab: the polls, their options and
 * their results are never drawn here. The organizer's name is shown to the admin only.
 */
export function OverviewEventCard({
  event,
  role,
}: {
  event: OverviewEvent;
  role: OverviewRole;
}) {
  const badge = STATUS_BADGE[event.status];
  const totals = overviewTotals([event]);
  const titleId = `${event.id}-title`;

  return (
    <section
      aria-labelledby={titleId}
      className="space-y-4 rounded-lg border border-line bg-surface p-5"
    >
      <div className="flex flex-wrap items-center gap-4">
        <div
          aria-hidden="true"
          className="flex size-14 shrink-0 flex-col items-center justify-center rounded-md bg-brand-soft text-brand-soft-foreground"
        >
          <span className="text-lg font-bold leading-none">{event.day}</span>
          <span className="text-xs font-semibold">{event.month}</span>
        </div>
        <div className="min-w-0 flex-1 basis-64">
          <h2 id={titleId} className="text-lg font-semibold">
            {event.title}
          </h2>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <Badge tone={badge.tone}>{badge.label}</Badge>
            {event.dates} · {event.venue}
            {role === "admin" && event.organizer && (
              <Badge tone="neutral">{event.organizer.name}</Badge>
            )}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <Stat
            label="Sessions with polls"
            value={`${totals.sessionsWithPolls} of ${totals.sessions}`}
          />
          <Stat
            label="Polls"
            value={`${totals.polls}${totals.openPolls > 0 ? ` · ${totals.openPolls} open` : ""}`}
          />
          <Stat label="Votes" value={formatCount(totals.votes)} />
        </dl>
      </div>

      {event.sessions.length === 0 ? (
        <p className="rounded-md bg-surface-subtle p-4 text-sm text-muted">
          No sessions match these filters in this event.
        </p>
      ) : totals.polls === 0 ? (
        <p className="rounded-md bg-surface-subtle p-4 text-sm text-muted">
          No polls in this event yet. Open any session and use its Polls tab to
          create one.
        </p>
      ) : null}

      {event.sessions.length > 0 && (
        <ul className="space-y-2">
          {event.sessions.map((session) => (
            <li key={session.id}>
              <SessionRow
                session={session}
                href={overviewSessionHref(role, event.id, session.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function SessionRow({
  session,
  href,
}: {
  session: OverviewSession;
  href: string;
}) {
  const badge = STATUS_BADGE[session.status];
  const breakdown = pollsBreakdown(session.polls);

  return (
    <Link
      href={href}
      className="flex items-center gap-4 rounded-lg border border-line p-4 hover:bg-surface-subtle"
    >
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <Badge tone={badge.tone}>{badge.label}</Badge>
          {session.whenLabel}
        </span>
        <span className="block font-semibold">{session.title}</span>
        <span className="block text-sm text-muted">
          {session.speakers} · {session.place}
        </span>
      </span>
      <span className="hidden shrink-0 text-right text-sm sm:block">
        <span className="block font-semibold">
          {pollsHeadline(session.polls)}
        </span>
        <span className="block text-muted">{breakdown ?? "Create a poll"}</span>
      </span>
      <span className="hidden w-24 shrink-0 text-right text-sm tabular-nums md:block">
        <span className="block font-semibold">
          {session.votes === null ? "—" : formatCount(session.votes)}
        </span>
        <span className="block text-muted">
          {session.reach === null ? "no votes" : `votes · ${session.reach}%`}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
    </Link>
  );
}
