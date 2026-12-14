"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { useDebouncedValue } from "@/src/core/hooks/use-debounced-value";
import { useLastDefined } from "@/src/core/hooks/use-last-defined";
import { useNow } from "@/src/core/hooks/use-now";
import { Alert, Button, SourceBadge, tabId, Tabs } from "@/src/core/ui";
import { useGetAdminSessionList } from "../hooks/useGetAdminSessionList";
import { useGetSessionFilterOptions } from "../hooks/useGetSessionFilterOptions";
import { listAdminSessionsQuerySchema } from "../schemas/admin-sessions.schemas";
import type { MySessionStatus } from "../schemas/my-sessions.schemas";
import {
  DEFAULT_ADMIN_SESSION_FILTERS,
  isFilteringAdminSessions,
  type AdminSessionFilters as Filters,
} from "../utils/admin-session-display";
import { MY_SESSION_TABS } from "../utils/my-session-display";
import { AdminSessionFilters } from "./AdminSessionFilters";
import { AdminSessionsTable } from "./AdminSessionsTable";
import { SessionListSkeleton } from "./SessionListSkeleton";

const PANEL_ID = "admin-sessions-panel";
const PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 300;

/**
 * The value of a select as the API's own enum, or undefined for "all" (and for anything the API
 * would not accept): the schema decides, so no cast is needed.
 */
const parseMode = (value: string) =>
  listAdminSessionsQuerySchema.shape.mode.safeParse(value).data;
const parseType = (value: string) =>
  listAdminSessionsQuerySchema.shape.type.safeParse(value).data;

/**
 * The admin's "Manage sessions" page (design board AdminSessions): every session of every event,
 * READ-ONLY. The tab, the search, the event, organizer, format and type selects and the page are
 * all asked of the server (GET /api/admin/sessions); the answer also carries the count of every
 * tab. The Event and Organizer choices come from their own APIs, fetched in parallel. While a new
 * choice loads the page shows the skeleton, never the rows of the previous one (only the counts
 * stay, so they do not flicker). A row (or its View button) opens the session's own page.
 */
export function ManageSessions() {
  const [tab, setTab] = useState<MySessionStatus>("all");
  const [filters, setFilters] = useState<Filters>(
    DEFAULT_ADMIN_SESSION_FILTERS,
  );
  const [page, setPage] = useState(1);
  const now = useNow(60_000).getTime();

  // The box updates at once; the API is asked once the user stops typing.
  const term = useDebouncedValue(filters.search.trim(), SEARCH_DELAY_MS);

  const list = useGetAdminSessionList({
    status: tab,
    search: term || undefined,
    eventId: filters.eventId === "all" ? undefined : filters.eventId,
    organizerId:
      filters.organizerId === "all" ? undefined : filters.organizerId,
    mode: parseMode(filters.mode),
    type: parseType(filters.type),
    page,
    pageSize: PAGE_SIZE,
  });

  // The select choices come from the events and organizers APIs, asked at the same time as the
  // list (neither waits for the other). Without them the selects just offer "all".
  const options = useGetSessionFilterOptions();

  // The counts come with the list's own answer. The meta is the query's own object (its identity
  // only changes when the answer does), which is what useLastDefined compares.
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
    setFilters(DEFAULT_ADMIN_SESSION_FILTERS);
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Manage sessions</h1>
          <p className="max-w-xl text-muted">
            Every session from every event and organizer.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" disabled>
            <Download aria-hidden="true" className="size-4" />
            Export CSV
          </Button>
          <SourceBadge source="static" />
        </div>
      </header>

      <Alert tone="info">
        Sessions are created by organizers. Open a session to see its details
        and who booked a seat.
      </Alert>

      <Tabs
        label="Filter sessions by status"
        tabs={MY_SESSION_TABS}
        counts={around?.counts}
        value={tab}
        onChange={changeTab}
        panelId={PANEL_ID}
      />

      <AdminSessionFilters
        filters={filters}
        events={options.data?.events ?? []}
        organizers={options.data?.organizers ?? []}
        onChange={changeFilters}
      />
      {options.isError && (
        <p role="alert" className="text-sm text-muted">
          The event and organizer filters could not be loaded.{" "}
          <button
            type="button"
            onClick={() => void options.refetch()}
            className="font-semibold underline"
          >
            Try again
          </button>
        </p>
      )}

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
            <Alert tone="error" title="We couldn't load the sessions">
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
          <AdminSessionsTable
            sessions={list.data.items}
            total={list.data.meta.total}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            isFiltered={isFilteringAdminSessions(tab, {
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
