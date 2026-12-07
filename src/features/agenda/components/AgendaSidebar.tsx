import { CalendarPlus, Download, WifiOff } from "lucide-react";
import Link from "next/link";
import { Button, buttonStyles, Card, SourceBadge } from "@/src/core/ui";
import type { AgendaStats } from "../types/agenda.types";

/**
 * Right-hand column of My agenda: export, seats, and whether it works offline.
 * "Add to Google Calendar" needs a Google sign-in (OAuth), which comes later, so it is shown
 * switched off and marked Static. The .ics download works now.
 */
export function AgendaSidebar({
  stats,
  exportCount,
  exported,
  lastSynced,
  onDownloadIcs,
  ticketsHref,
}: {
  stats: AgendaStats;
  /** How many sessions go into the calendar (first choices only). */
  exportCount: number;
  /** How many sessions the last .ics file held; null before the first export. */
  exported: number | null;
  /** "10:42": when the saved copy was last updated. */
  lastSynced: string;
  onDownloadIcs: () => void;
  ticketsHref: string;
}) {
  return (
    <aside
      aria-label="Export, seats and offline use"
      className="space-y-4 lg:sticky lg:top-4"
    >
      <Card title="Export your agenda">
        <div className="space-y-3">
          <p className="text-sm text-muted">
            Adds {exportCount} {exportCount === 1 ? "session" : "sessions"} to
            your calendar. Backups and cancelled sessions are left out.
          </p>
          <div className="space-y-1.5">
            <Button variant="secondary" fullWidth disabled>
              <CalendarPlus aria-hidden="true" className="size-4" />
              Add to Google Calendar
            </Button>
            <p className="flex items-center gap-2 text-xs text-muted">
              <SourceBadge source="static" />
              Needs a Google sign-in, coming later.
            </p>
          </div>
          <Button
            variant="secondary"
            fullWidth
            disabled={exportCount === 0}
            onClick={onDownloadIcs}
          >
            <Download aria-hidden="true" className="size-4" />
            Download .ics file
          </Button>
          <p className="text-xs text-muted">
            Works with Apple Calendar and Outlook.
          </p>
          {exported !== null && (
            <p role="status" className="text-sm font-semibold text-success">
              Calendar file ready: {exported}{" "}
              {exported === 1 ? "session" : "sessions"}.
            </p>
          )}
        </div>
      </Card>

      <Card title="Seats">
        <div className="space-y-2">
          <p className="text-sm">
            <strong>{stats.seatsBooked} booked</strong>
            {stats.seatsToBook > 0 && <> · {stats.seatsToBook} to book</>}
          </p>
          <p className="text-sm text-muted">
            Planning a session does not hold a seat. Sessions that need one show
            a Book seat button.
          </p>
          <Link
            href={ticketsHref}
            className={buttonStyles({ variant: "secondary", fullWidth: true })}
          >
            See my tickets
          </Link>
        </div>
      </Card>

      <Card title="Available offline">
        <p className="flex items-start gap-2 text-sm text-muted">
          <WifiOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>Saved on this device. Last synced today, {lastSynced}.</span>
        </p>
      </Card>
    </aside>
  );
}
