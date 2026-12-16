import { CircleCheck } from "lucide-react";
import { formatSavedAt } from "@/src/core/format/india-day";
import { Card, SourceBadge } from "@/src/core/ui";

/**
 * The column beside the day: the "Available offline" card. The schedule is kept on the device
 * (speakerSchedulePersistRule), so the card says what is saved and when it was last fetched from the
 * server. A copy opened offline days later says so: the day is spelled out when it is not today.
 */
export function ScheduleAside({
  savedAt,
  now,
}: {
  /** When the calendar's days were last fetched from the server (ISO). */
  savedAt: string;
  /** The current time (ISO), to say "today" or the day. */
  now: string;
}) {
  return (
    <aside className="flex w-full flex-col gap-4 lg:w-80 lg:shrink-0">
      <Card title="Available offline" action={<SourceBadge source="live" />}>
        <p className="mb-3 text-sm text-muted">
          Your calendar and the next days with sessions are saved on this device
          and open without a connection. Other days open offline once you have
          viewed them while online.
        </p>
        <p className="flex items-center gap-2 text-sm font-semibold text-success">
          <CircleCheck aria-hidden="true" className="size-4" />
          Last synced {formatSavedAt(savedAt, now)}
        </p>
      </Card>
    </aside>
  );
}
