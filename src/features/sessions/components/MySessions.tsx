"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useDebouncedValue } from "@/src/core/hooks/use-debounced-value";
import { useLastDefined } from "@/src/core/hooks/use-last-defined";
import { useNow } from "@/src/core/hooks/use-now";
import { Alert, Button, buttonStyles, tabId, Tabs } from "@/src/core/ui";
import { useGetMySessions } from "../hooks/useGetMySessions";
import { SESSION_ROUTES } from "../routes";
import type { MySessionStatus } from "../schemas/my-sessions.schemas";
import {
  DEFAULT_MY_SESSION_FILTERS,
  isFilteringMySessions,
  MY_SESSION_TABS,
  type MySessionFilters as Filters,
} from "../utils/my-session-display";
import { SessionFilters } from "./SessionFilters";
import { SessionListSkeleton } from "./SessionListSkeleton";
import { SessionsTable } from "./SessionsTable";

const PANEL_ID = "sessions-panel";
const PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 300;

/**
 * The speaker's "My sessions" page: their talks, workshops and panels across events. The tab, the
 * search, the event, the format, the sort and the page are all asked of the server
 * (GET /api/me/speaker-sessions); the answer also carries the count of every tab and the events
 * for the Event select. While a new choice loads the page shows the skeleton, never the rows of
 * the previous one (only the counts and the select's choices stay, so they do not flicker).
 */
export function MySessions() {
  const [tab, setTab] = useState<MySessionStatus>("all");
  const [filters, setFilters] = useState<Filters>(DEFAULT_MY_SESSION_FILTERS);
  const [page, setPage] = useState(1);
  const now = useNow(60_000).getTime();

  // The box updates at once; the API is asked once the user stops typing.
  const term = useDebouncedValue(filters.search.trim(), SEARCH_DELAY_MS);

  const list = useGetMySessions({
    status: tab,
    search: term || undefined,
    eventId: filters.eventId === "all" ? undefined : filters.eventId,
    type:
      filters.type === "all"
        ? undefined
        : (filters.type as "talk" | "workshop" | "panel" | "keynote"),
    sort: filters.sort,
    page,
    pageSize: PAGE_SIZE,
  });

  // The counts and the events come with the list's own answer. The meta is the query's own object
  // (its identity only changes when the answer does), which is what useLastDefined compares.
  const around = useLastDefined(list.data?.meta);

  // A new tab or filter starts again from the first page.
  function changeTab(next: MySessionStatus) {
    setTab(next);
    setPage(1);
  }
  function changeFilters(patch: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }
  function clearFilters() {
    setTab("all");
    setFilters((current) => ({
      ...DEFAULT_MY_SESSION_FILTERS,
      sort: current.sort,
    }));
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">My sessions</h1>
          <p className="text-muted">
            Talks, workshops and panels you&apos;re presenting across events.
          </p>
        </div>
        <Link
          href={SESSION_ROUTES.create}
          className={buttonStyles({ variant: "primary" })}
        >
          <Plus aria-hidden="true" className="size-4" />
          Submit a session
        </Link>
      </header>

      <Tabs
        label="Filter sessions by status"
        tabs={MY_SESSION_TABS}
        counts={around?.counts}
        value={tab}
        onChange={changeTab}
        panelId={PANEL_ID}
      />

      <SessionFilters
        filters={filters}
        events={around?.events ?? []}
        onChange={changeFilters}
      />

      <div
        role="tabpanel"
        id={PANEL_ID}
        aria-labelledby={tabId(PANEL_ID, tab)}
        className="overflow-hidden rounded-lg border border-line bg-surface"
      >
        {list.isPending ? (
          <SessionListSkeleton />
        ) : list.isError ? (
          <div className="p-5">
            <Alert tone="error" title="We couldn't load your sessions">
              {list.error.message}
              <Button
                variant="secondary"
                onClick={() => void list.refetch()}
                className="mt-3"
              >
                Try again
              </Button>
            </Alert>
          </div>
        ) : (
          <SessionsTable
            sessions={list.data.items}
            total={list.data.meta.total}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            isFiltered={isFilteringMySessions(tab, {
              ...filters,
              search: term,
            })}
            onClearFilters={clearFilters}
            now={now}
          />
        )}
      </div>
    </div>
  );
}
