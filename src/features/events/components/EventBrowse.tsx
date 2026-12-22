"use client";

import { CalendarX, Search, SearchX, X } from "lucide-react";
import { useId, useState } from "react";
import { formatCount } from "@/src/core/format/format-number";
import { Alert, Button, TablePagination } from "@/src/core/ui";
import { useGetPublicEventList } from "../hooks/useGetPublicEventList";
import type {
  PublicEventSort,
  PublicEventWhen,
} from "../schemas/event-public.schemas";
import { PublicEventCard } from "./PublicEventCard";
import { PublicEventFilters, type PriceFilter } from "./PublicEventFilters";

// Also the first address the service worker saves while it installs (WARM_UP_DATA in
// core/pwa/sw-routes.ts, checked by warm-up-urls.test.tsx): change both together.
const PAGE_SIZE = 10;

const GRID_CLASS =
  "grid grid-cols-[repeat(auto-fill,minmax(17.5rem,1fr))] gap-6";

/**
 * The events everyone can browse (GET /api/events): published events as cards, searched by title,
 * filtered by date and price, sorted and paged by the server. Guests can use it too.
 */
export function EventBrowse() {
  const searchId = useId();

  // What is typed in the box, and what was last searched for (the one the list is loaded with).
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [when, setWhen] = useState<PublicEventWhen>("upcoming");
  const [price, setPrice] = useState<PriceFilter>("all");
  const [sort, setSort] = useState<PublicEventSort>("soonest");
  const [page, setPage] = useState(1);

  const events = useGetPublicEventList({
    search: term,
    // "all" is not a value the API knows: it is the same as leaving the filter out.
    price: price === "all" ? undefined : price,
    when,
    sort,
    page,
    pageSize: PAGE_SIZE,
  });

  // Any change to what is asked for starts again from the first page.
  function changeWhen(next: PublicEventWhen) {
    setWhen(next);
    setPage(1);
  }
  function changePrice(next: PriceFilter) {
    setPrice(next);
    setPage(1);
  }
  function changeSort(next: PublicEventSort) {
    setSort(next);
    setPage(1);
  }
  function clearSearch() {
    setSearch("");
    setTerm("");
    setPage(1);
  }

  const isFiltered = term !== "" || when !== "upcoming" || price !== "all";
  const clearAll = () => {
    clearSearch();
    setWhen("upcoming");
    setPrice("all");
  };

  const items = events.data?.items ?? [];
  const total = events.data?.meta.total ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Discover events</h1>
        <p className="text-muted">
          Conferences, workshops and meetups. Browse freely; log in to register.
        </p>
      </header>

      {/* Searches when the visitor presses Search or Enter, not on every key. */}
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setTerm(search.trim());
          setPage(1);
        }}
        className="rounded-lg border border-line bg-surface p-4 sm:p-5"
      >
        <label htmlFor={searchId} className="text-sm font-semibold">
          Find an event
        </label>
        <div className="mt-2 flex flex-wrap gap-2.5">
          <div className="relative min-w-60 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted"
            />
            <input
              id={searchId}
              type="search"
              placeholder="Search by event name"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full rounded-md border border-field bg-surface py-2.5 pl-11 pr-3 placeholder:text-muted/70"
            />
          </div>
          <Button type="submit" className="px-6">
            Search
          </Button>
          {(term !== "" || search !== "") && (
            <Button variant="secondary" onClick={clearSearch}>
              <X aria-hidden="true" className="size-4" />
              Clear
            </Button>
          )}
        </div>
        <p className="mt-2 text-sm text-muted">
          Searches the event name. Press Enter or Search.
        </p>
      </form>

      <PublicEventFilters
        when={when}
        price={price}
        sort={sort}
        onWhenChange={changeWhen}
        onPriceChange={changePrice}
        onSortChange={changeSort}
        onClear={clearAll}
        canClear={isFiltered}
      />

      <section aria-label="Events" className="flex flex-col gap-5">
        <h2 className="text-lg font-semibold">
          {events.isSuccess
            ? term
              ? `${formatCount(total)} ${total === 1 ? "event matches" : "events match"} “${term}”`
              : `${formatCount(total)} ${total === 1 ? "event" : "events"}`
            : "Events"}
        </h2>

        {events.isPending ? (
          <div
            role="status"
            aria-label="Loading events"
            className={`${GRID_CLASS} animate-pulse motion-reduce:animate-none`}
          >
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="overflow-hidden rounded-xl border border-line bg-surface"
              >
                <div className="aspect-video bg-surface-subtle" />
                <div className="space-y-2.5 p-5">
                  <div className="h-5 w-3/4 rounded bg-surface-subtle" />
                  <div className="h-4 w-1/2 rounded bg-surface-subtle" />
                  <div className="h-4 w-2/3 rounded bg-surface-subtle" />
                </div>
              </div>
            ))}
          </div>
        ) : events.isError ? (
          <Alert tone="error" title="We couldn't load the events">
            {events.error.message}
            <Button
              variant="secondary"
              onClick={() => void events.refetch()}
              className="mt-3"
            >
              Try again
            </Button>
          </Alert>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line bg-surface px-5 py-14 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-surface-subtle text-muted">
              {isFiltered ? (
                <SearchX aria-hidden="true" className="size-6" />
              ) : (
                <CalendarX aria-hidden="true" className="size-6" />
              )}
            </span>
            <p className="text-base font-semibold">
              {isFiltered ? "No events match." : "No events yet."}
            </p>
            <p className="max-w-sm text-sm text-muted">
              {isFiltered
                ? "Try a shorter name, or change the date and price filters."
                : "Events show up here once an organizer publishes them."}
            </p>
            {isFiltered && (
              <Button variant="secondary" onClick={clearAll} className="mt-2">
                Clear search and filters
              </Button>
            )}
          </div>
        ) : (
          <>
            <ul className={GRID_CLASS}>
              {items.map((event) => (
                <PublicEventCard key={event.slug} event={event} />
              ))}
            </ul>
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              <TablePagination
                page={page}
                pageSize={PAGE_SIZE}
                total={total}
                itemCount={items.length}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
