"use client";

import { SearchX } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useLastDefined } from "@/src/core/hooks/use-last-defined";
import { Button, Card, FilterSelect, StateMessage, Tabs } from "@/src/core/ui";
import { useGetOverviewOrganizerOptions } from "../hooks/useGetOverviewOrganizerOptions";
import {
  POLL_OVERVIEW_PAGE_SIZE,
  useGetPollOverview,
} from "../hooks/useGetPollOverview";
import type { OverviewStatusFilter } from "../schemas/polls-overview.schemas";
import type {
  OverviewFilters,
  OverviewRole,
} from "../types/polls-overview.types";
import {
  DEFAULT_OVERVIEW_FILTERS,
  hasActiveOverviewFilters,
  OVERVIEW_STATUS_TABS,
} from "../utils/polls-overview";
import { toOverviewEvents } from "../utils/polls-overview-map";
import { LiveNowStrip } from "./LiveNowStrip";
import { OverviewEventCard } from "./OverviewEventCard";
import { OverviewKpis } from "./OverviewKpis";
import {
  OverviewEmpty,
  OverviewError,
  OverviewSkeleton,
} from "./PollsOverviewStates";

const SUBTITLE: Record<OverviewRole, string> = {
  organizer: "The sessions of your events that have polls, grouped by event.",
  admin:
    "The sessions that have polls, across every organizer and event on the platform.",
  speaker: "Polls in the sessions you present, grouped by event.",
};

type PollsOverviewProps = {
  role: OverviewRole;
  /** The link under "nothing to list". */
  emptyAction?: { href: string; label: string };
};

/**
 * The polls overview for one role (organizer, admin or speaker): the figures, the sessions running
 * now, and the events with a compact row per session. It is a list: a row opens the session's Polls
 * tab, where the polls and their results are, and where they are created and managed. All of it
 * comes from GET /api/polls/overview, whose reach follows the caller's permission; `role` only
 * changes the words, the cards and where a row leads. The status tab, the event and (for the
 * admin) the organizer are asked of the server; a new choice shows the skeleton, never the rows of
 * the previous one (only the counts and the select choices stay, so they do not flicker).
 */
export function PollsOverview({ role, emptyAction }: PollsOverviewProps) {
  const panelId = useId();
  const [filters, setFilters] = useState<OverviewFilters>(
    DEFAULT_OVERVIEW_FILTERS,
  );
  const change = (patch: Partial<OverviewFilters>) =>
    setFilters((current) => ({ ...current, ...patch }));

  const list = useGetPollOverview({
    status: filters.status === "all" ? undefined : filters.status,
    eventId: filters.eventId === "all" ? undefined : filters.eventId,
    organizerId:
      role === "admin" && filters.organizerId !== "all"
        ? filters.organizerId
        : undefined,
    // The organizer's and the admin's pages list the sessions that have polls; a session with none
    // is not shown. (The speaker's page lists all their sessions, to prepare a first poll.)
    withPolls: role === "speaker" ? undefined : "true",
  });
  // The admin's organizers come from the organizers API (only the admin has that select).
  const organizerOptions = useGetOverviewOrganizerOptions(role === "admin");

  const pages = list.data?.pages;
  // The counts, the figures and the select choices are the same on every page: the last one wins.
  const around = useLastDefined(pages?.at(-1)?.meta);
  const events = useMemo(
    () => toOverviewEvents((pages ?? []).flatMap((page) => page.items)),
    [pages],
  );
  const filtered = hasActiveOverviewFilters(filters);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Polls</h1>
        <p className="text-muted">{SUBTITLE[role]}</p>
      </div>

      {list.isPending && !around && <OverviewSkeleton />}
      {list.isError && !around && (
        <OverviewError onRetry={() => void list.refetch()} />
      )}

      {around && (
        <>
          <OverviewKpis role={role} totals={around.totals} />
          <LiveNowStrip events={events} role={role} />

          <div className="flex flex-wrap items-end justify-between gap-3">
            <Tabs
              label="Filter sessions"
              tabs={OVERVIEW_STATUS_TABS}
              counts={around.counts}
              value={filters.status}
              onChange={(status: OverviewStatusFilter) => change({ status })}
              panelId={panelId}
            />
            <div className="flex flex-wrap gap-3">
              <FilterSelect
                label="Event"
                value={filters.eventId}
                onChange={(eventId) => change({ eventId })}
                options={[
                  { value: "all", label: "All events" },
                  ...around.events.map((event) => ({
                    value: event.id,
                    label: event.title,
                  })),
                ]}
              />
              {role === "admin" && (
                <FilterSelect
                  label="Organizer"
                  value={filters.organizerId}
                  // The events offered change with the organizer, so a chosen event is let go.
                  onChange={(organizerId) =>
                    change({ organizerId, eventId: "all" })
                  }
                  options={[
                    { value: "all", label: "All organizers" },
                    ...(organizerOptions.data ?? []).map((organizer) => ({
                      value: organizer.id,
                      label: organizer.name,
                    })),
                  ]}
                />
              )}
            </div>
          </div>

          <div id={panelId} role="tabpanel" className="space-y-5">
            {list.isPending ? (
              <OverviewSkeleton />
            ) : list.isError ? (
              <OverviewError onRetry={() => void list.refetch()} />
            ) : events.length === 0 ? (
              filtered ? (
                <Card>
                  <StateMessage
                    icon={SearchX}
                    title="No sessions match these filters"
                    text="Try another event or status, or clear the filters."
                    action={
                      <Button
                        variant="secondary"
                        onClick={() => setFilters(DEFAULT_OVERVIEW_FILTERS)}
                      >
                        Clear filters
                      </Button>
                    }
                  />
                </Card>
              ) : (
                <OverviewEmpty role={role} action={emptyAction} />
              )
            ) : (
              <>
                {events.map((event) => (
                  <OverviewEventCard key={event.id} event={event} role={role} />
                ))}
                {list.hasNextPage && (
                  <div className="flex justify-center">
                    <Button
                      variant="secondary"
                      isPending={list.isFetchingNextPage}
                      onClick={() => void list.fetchNextPage()}
                    >
                      Show next {POLL_OVERVIEW_PAGE_SIZE} events
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
