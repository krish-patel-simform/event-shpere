"use client";

import { useId, useState } from "react";
import {
  Alert,
  Button,
  Card,
  FilterSelect,
  SourceBadge,
  StateMessage,
  Tabs,
} from "@/src/core/ui";
import { SearchX } from "lucide-react";
import type {
  OverviewEvent,
  OverviewFilters,
  OverviewRole,
  OverviewSessionFilter,
} from "../types/polls-overview.types";
import {
  countBySessionStatus,
  DEFAULT_OVERVIEW_FILTERS,
  filterOverview,
  hasActiveOverviewFilters,
  organizersOf,
  OVERVIEW_STATUS_TABS,
  overviewTotals,
} from "../utils/polls-overview";
import { sampleOverview } from "../utils/polls-overview.sample";
import { LiveNowStrip } from "./LiveNowStrip";
import { OverviewEventCard } from "./OverviewEventCard";
import { OverviewKpis } from "./OverviewKpis";
import {
  OverviewEmpty,
  OverviewError,
  OverviewSkeleton,
} from "./PollsOverviewStates";

const SUBTITLE: Record<OverviewRole, string> = {
  organizer: "Live polls across all your events, grouped by event.",
  admin: "Polls across every organizer and event on the platform.",
};

type PollsOverviewProps = {
  role: OverviewRole;
  /** The events with their sessions. Sample data until the overview API is wired. */
  events?: readonly OverviewEvent[];
  state?: "ready" | "loading" | "error";
  onRetry?: () => void;
  /** The link under "nothing to list". */
  emptyAction?: { href: string; label: string };
};

/**
 * The polls overview for one role (organizer or admin): the figures, the sessions running
 * now, and the events with a compact row per session. It is a list: a row opens the session's Polls
 * tab, where the polls and their results are. Filters narrow it by session status, event and, for
 * the admin, organizer. Runs on sample data for now, so every screen is marked Static.
 */
export function PollsOverview({
  role,
  events = sampleOverview(role),
  state = "ready",
  onRetry,
  emptyAction,
}: PollsOverviewProps) {
  const panelId = useId();
  const [filters, setFilters] = useState<OverviewFilters>(
    DEFAULT_OVERVIEW_FILTERS,
  );
  const change = (patch: Partial<OverviewFilters>) =>
    setFilters((current) => ({ ...current, ...patch }));

  const visible = filterOverview(events, filters);
  const filtered = hasActiveOverviewFilters(filters);
  const organizers = organizersOf(events);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">Polls</h1>
          <SourceBadge source="static" />
        </div>
        <p className="text-muted">{SUBTITLE[role]}</p>
      </div>

      <Alert tone="info" title="Sample data">
        These events and numbers are examples. Nothing is loaded from the server
        yet.
      </Alert>

      {state === "loading" && <OverviewSkeleton />}
      {state === "error" && <OverviewError onRetry={onRetry} />}

      {state === "ready" && events.length === 0 && (
        <OverviewEmpty role={role} action={emptyAction} />
      )}

      {state === "ready" && events.length > 0 && (
        <>
          <OverviewKpis role={role} totals={overviewTotals(events)} />
          <LiveNowStrip events={events} />

          <div className="flex flex-wrap items-end justify-between gap-3">
            <Tabs
              label="Filter sessions"
              tabs={OVERVIEW_STATUS_TABS}
              counts={countBySessionStatus(events)}
              value={filters.status}
              onChange={(status: OverviewSessionFilter) => change({ status })}
              panelId={panelId}
            />
            <div className="flex flex-wrap gap-3">
              <FilterSelect
                label="Event"
                value={filters.eventId}
                onChange={(eventId) => change({ eventId })}
                options={[
                  { value: "all", label: "All events" },
                  ...events.map((event) => ({
                    value: event.id,
                    label: event.title,
                  })),
                ]}
              />
              {role === "admin" && (
                <FilterSelect
                  label="Organizer"
                  value={filters.organizerId}
                  onChange={(organizerId) => change({ organizerId })}
                  options={[
                    { value: "all", label: "All organizers" },
                    ...organizers.map((organizer) => ({
                      value: organizer.id,
                      label: organizer.name,
                    })),
                  ]}
                />
              )}
            </div>
          </div>

          <div id={panelId} role="tabpanel" className="space-y-5">
            {visible.length === 0 ? (
              <Card>
                <StateMessage
                  icon={SearchX}
                  title="No sessions match these filters"
                  text="Try another event or status, or clear the filters."
                  action={
                    filtered ? (
                      <Button
                        variant="secondary"
                        onClick={() => setFilters(DEFAULT_OVERVIEW_FILTERS)}
                      >
                        Clear filters
                      </Button>
                    ) : undefined
                  }
                />
              </Card>
            ) : (
              visible.map((event) => (
                <OverviewEventCard key={event.id} event={event} role={role} />
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
