import { Download, WifiOff } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button, buttonStyles, Card } from "@/src/core/ui";
import type { AgendaStats } from "../types/agenda.types";

/**
 * Right-hand column of My agenda: export, seats, and whether it works offline. The Google Calendar
 * controls come in as `googleCalendar` (they talk to the API; this column only shows what it is
 * given). The .ics download works without Google.
 */
export function AgendaSidebar({
  stats,
  exportCount,
  exported,
  lastSynced,
  onDownloadIcs,
  ticketsHref,
  googleCalendar,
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
  /** The Google Calendar controls; nothing is shown in their place when it is missing. */
  googleCalendar?: ReactNode;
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
          {googleCalendar}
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
