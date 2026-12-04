"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { useNow } from "@/src/core/hooks/use-now";
import { Alert, Badge, Button, Card, SourceBadge, Tabs } from "@/src/core/ui";
import { MY_POLLS_PAGE_SIZE, useGetMyPolls } from "../hooks/useGetMyPolls";
import { attendeePollHref } from "../routes";
import type {
  MyPollEventGroupDto,
  MyPollOrder,
  MyPollStatus,
} from "../schemas/my-polls.schemas";
import {
  eventHeading,
  firstPollToVote,
  sessionPlace,
  sessionWhen,
} from "../utils/my-polls-display";
import { pollErrorMessage } from "../utils/poll-errors";
import { AttendeePollRow } from "./AttendeePollRow";
import { LivePollsEmpty, LivePollsSkeleton } from "./LivePollsStates";

const STATUS_TABS = [
  { key: "open", label: "Live now", tone: "success" },
  { key: "closed", label: "Closed" },
] as const;

const ORDER_OPTIONS: readonly { value: MyPollOrder; label: string }[] = [
  { value: "newest", label: "Newest opened first" },
  { value: "oldest", label: "Oldest opened first" },
];

const STATUS_BADGE = {
  live: { label: "Live now", tone: "success" },
  upcoming: { label: "Upcoming", tone: "brand" },
  ended: { label: "Ended", tone: "neutral" },
} as const;

const SELECT_CLASS =
  "rounded-md border border-field bg-surface px-3 py-2.5 text-sm text-foreground disabled:text-muted";

/**
 * The attendee's "Live polls": the polls of the sessions they booked a seat in, grouped by event
 * and then session, read from GET /api/me/polls. The tabs ask for the live polls or the closed
 * ones, the sort for the newest or the oldest opened first, and the list comes five events at a
 * time ("Show next 5 events"). Each poll is one row that opens its own page, where the person
 * votes and sees the results. A tab or sort that is not loaded yet shows the skeleton, never the
 * rows of the previous one.
 */
export function AttendeePollsPage() {
  const panelId = useId();
  const now = useNow(60_000).getTime();
  const [status, setStatus] = useState<MyPollStatus>("open");
  const [order, setOrder] = useState<MyPollOrder>("newest");
  const query = useGetMyPolls(status, order);

  const pages = query.data?.pages ?? [];
  const groups = pages.flatMap((page) => page.items);
  const meta = pages.at(-1)?.meta;
  const toVote = status === "open" ? firstPollToVote(groups) : null;
  const eventLabelId = useId();

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">Live polls</h1>
          <SourceBadge source="live" />
        </div>
        <p className="text-muted">
          Vote in polls from the sessions you booked. Your votes are anonymous.
        </p>
      </div>

      {toVote && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/30 bg-success-soft p-4 text-success"
        >
          <div>
            <p className="font-semibold">A poll is open for your vote</p>
            <p className="text-sm">
              “{toVote.poll.question}” · {toVote.session.title} ·{" "}
              {sessionPlace(toVote.session)}
            </p>
          </div>
          <Link
            href={attendeePollHref(toVote.poll.id)}
            className="rounded-md bg-success px-4 py-2 text-sm font-semibold text-surface hover:opacity-90"
          >
            Vote now
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <Tabs
          label="Filter polls by status"
          tabs={STATUS_TABS}
          counts={meta ? { [status]: meta.totalPolls } : {}}
          value={status}
          onChange={setStatus}
          panelId={panelId}
        />
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Sort
            <select
              value={order}
              onChange={(event) => setOrder(event.target.value as MyPollOrder)}
              className={SELECT_CLASS}
            >
              {ORDER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {/* No event filter in the API yet: shown, switched off, and marked Static. */}
          <div className="flex items-end gap-2">
            <span className="flex flex-col gap-1 text-xs font-semibold text-muted">
              <span id={eventLabelId}>Event</span>
              <select
                aria-labelledby={eventLabelId}
                disabled
                className={SELECT_CLASS}
              >
                <option>All my events</option>
              </select>
            </span>
            <SourceBadge source="static" />
          </div>
        </div>
      </div>

      <div id={panelId} className="space-y-5">
        {query.isPending ? (
          <LivePollsSkeleton />
        ) : query.isError && !query.data ? (
          <Alert tone="error" title="We couldn't load your polls">
            {pollErrorMessage(query.error)}
            <Button
              variant="secondary"
              onClick={() => void query.refetch()}
              className="mt-3"
            >
              Try again
            </Button>
          </Alert>
        ) : groups.length === 0 ? (
          <Card>
            <LivePollsEmpty status={status} />
          </Card>
        ) : (
          <>
            {groups.map((group) => (
              <EventPolls key={group.event.id} group={group} now={now} />
            ))}

            {query.isFetchNextPageError && (
              <Alert tone="error" title="We couldn't load more polls">
                {pollErrorMessage(query.error)}
              </Alert>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted">
                Showing {groups.length} of {meta?.total ?? groups.length}{" "}
                {meta?.total === 1 ? "event" : "events"}
              </p>
              {query.hasNextPage && (
                <Button
                  variant="secondary"
                  isPending={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                >
                  Show next {MY_POLLS_PAGE_SIZE} events
                </Button>
              )}
            </div>
          </>
        )}
      </div>

      <p className="text-sm text-muted">
        Polls from sessions you booked a seat in are shown here. A session you
        cancelled, or never booked, is not.
      </p>
    </div>
  );
}

function EventPolls({
  group,
  now,
}: {
  group: MyPollEventGroupDto;
  now: number;
}) {
  const { event, sessions } = group;
  const heading = eventHeading(event, now);
  const badge = STATUS_BADGE[heading.status];
  return (
    <section
      aria-labelledby={`${event.id}-title`}
      className="space-y-4 rounded-lg border border-line bg-surface p-5"
    >
      <div className="flex flex-wrap items-center gap-4">
        <div
          aria-hidden="true"
          className="flex size-14 flex-col items-center justify-center rounded-md bg-brand-soft text-brand-soft-foreground"
        >
          <span className="text-lg font-bold leading-none">{heading.day}</span>
          <span className="text-xs font-semibold">{heading.month}</span>
        </div>
        <div className="min-w-0">
          <h2 id={`${event.id}-title`} className="text-lg font-semibold">
            {event.title}
          </h2>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <Badge tone={badge.tone}>{badge.label}</Badge>
            {heading.dates} · {heading.venue}
            <Badge tone="neutral">You booked sessions</Badge>
          </p>
        </div>
      </div>

      {sessions.map((session) => {
        const when = sessionWhen(session, event.timezone);
        return (
          <div key={session.id} className="space-y-3">
            <div>
              <h3 className="font-semibold">{session.title}</h3>
              <p className="text-sm text-muted">
                {[
                  when,
                  sessionPlace(session),
                  session.speakers.length > 0
                    ? session.speakers.join(", ")
                    : null,
                  "You booked this session",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <ul className="space-y-2">
              {session.polls.map((poll) => (
                <li key={poll.id}>
                  <AttendeePollRow poll={poll} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
