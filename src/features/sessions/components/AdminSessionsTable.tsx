import { Eye } from "lucide-react";
import Link from "next/link";
import {
  Badge,
  Button,
  buttonStyles,
  ClickableRow,
  cn,
  TablePagination,
} from "@/src/core/ui";
import { eventHref } from "../../events";
import { eventSessionHref } from "../routes";
import type { AdminSessionDto } from "../schemas/admin-sessions.schemas";
import { mySessionBadge, mySessionSubline } from "../utils/my-session-display";
import { sessionPlace } from "../utils/organizer-session-display";
import { Dash, Demand, When } from "./SessionsTable";

const TH = "px-4 py-2.5 font-semibold";

type AdminSessionsTableProps = {
  /** The sessions of this page, already filtered and sorted by the server. */
  sessions: readonly AdminSessionDto[];
  /** Sessions matching the filters, over all pages. */
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  /** A tab or filter is active, so an empty list means "no match". */
  isFiltered: boolean;
  onClearFilters: () => void;
  /** The current time (ms): a scheduled session that is over is shown as Completed. */
  now: number;
};

/**
 * Every session of every event, read-only: the admin changes nothing here. The title, the whole
 * row and the "View" button open the session's own page (its facts and who booked a seat), which
 * already works for an admin.
 */
export function AdminSessionsTable({
  sessions,
  total,
  page,
  pageSize,
  onPageChange,
  isFiltered,
  onClearFilters,
  now,
}: AdminSessionsTableProps) {
  if (sessions.length === 0) {
    return (
      <div className="space-y-3 px-5 py-10 text-center">
        <p className="text-muted">
          {isFiltered
            ? "No sessions match your filters."
            : "No sessions have been created yet."}
        </p>
        {isFiltered && (
          <Button variant="secondary" onClick={onClearFilters}>
            Clear filters
          </Button>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="relative overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Sessions from every event</caption>
          <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className={TH}>
                Session
              </th>
              <th scope="col" className={TH}>
                Event
              </th>
              <th scope="col" className={TH}>
                Organizer
              </th>
              <th scope="col" className={TH}>
                Where
              </th>
              <th scope="col" className={cn(TH, "whitespace-nowrap")}>
                Time
              </th>
              <th scope="col" className={cn(TH, "whitespace-nowrap")}>
                Seats taken
              </th>
              <th scope="col" className={TH}>
                Status
              </th>
              <th scope="col" className={TH}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => {
              const status = mySessionBadge(session, now);
              const sessionPage = eventSessionHref(
                session.event.id,
                session.id,
              );
              return (
                <ClickableRow
                  key={session.id}
                  className="border-t border-line align-middle"
                >
                  <td className="min-w-64 px-4 py-3">
                    <Link
                      href={sessionPage}
                      data-row-link
                      className="font-semibold hover:underline"
                    >
                      {session.title}
                    </Link>
                    <p className="text-muted">{mySessionSubline(session)}</p>
                  </td>
                  <td className="min-w-48 px-4 py-3">
                    <Link
                      href={eventHref(session.event.id)}
                      className="hover:underline"
                    >
                      {session.event.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{session.organizer.name}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {session.hallName || session.mode === "online" ? (
                      sessionPlace(session)
                    ) : (
                      <Dash />
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <When session={session} />
                  </td>
                  <td className="min-w-36 px-4 py-3">
                    {session.status === "scheduled" ? (
                      <Demand session={session} />
                    ) : (
                      <Dash />
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={status.tone} className="gap-1.5">
                      <span
                        aria-hidden="true"
                        className="size-1.5 rounded-full bg-current"
                      />
                      {status.label}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={sessionPage}
                      aria-label={`View session ${session.title}`}
                      className={buttonStyles({ variant: "secondary" })}
                    >
                      <Eye aria-hidden="true" className="size-4" />
                      View
                    </Link>
                  </td>
                </ClickableRow>
              );
            })}
          </tbody>
        </table>
      </div>
      <TablePagination
        page={page}
        pageSize={pageSize}
        total={total}
        itemCount={sessions.length}
        onPageChange={onPageChange}
      />
    </>
  );
}
