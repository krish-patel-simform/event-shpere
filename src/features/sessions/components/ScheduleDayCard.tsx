"use client";

import { CalendarX, WifiOff } from "lucide-react";
import {
  isNetworkError,
  showsStoredCopy,
} from "@/src/core/api-client/network-error";
import { dayStart, formatDayLong } from "@/src/core/format/india-day";
import { Alert, Button, ListSkeleton, StateMessage } from "@/src/core/ui";
import { useGetSpeakerScheduleDay } from "../hooks/useGetSpeakerScheduleDay";
import type { ScheduleScope } from "../schemas/speaker-schedule.schemas";
import { sessionCountText } from "../utils/speaker-schedule-display";
import { ScheduleItemRow } from "./ScheduleItemRow";

/**
 * The sessions of one IST day, as a card: its own request (GET /api/me/speaker-schedule), so a
 * new day or scope shows the skeleton and never the rows of the previous one. Loading, error (with
 * a retry) and empty are each their own state.
 */
export function ScheduleDayCard({
  date,
  scope,
  now,
}: {
  /** The IST day, "2026-12-09". */
  date: string;
  scope: ScheduleScope;
  /** In ms, for the "Live now" badge. */
  now: number;
}) {
  const day = useGetSpeakerScheduleDay(date, scope);
  // Offline and this day was never saved on the device: the request waits (paused) or fails with no
  // answer. Said on its own, so the calendar around it (which is saved) stays.
  const notSaved =
    day.data === undefined &&
    (day.fetchStatus === "paused" || isNetworkError(day.error));

  return (
    <section
      aria-label="Sessions of the day"
      className="min-w-0 flex-1 overflow-hidden rounded-lg border border-line bg-surface"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-subtle px-5 py-4">
        <h2 className="font-semibold">{formatDayLong(dayStart(date))}</h2>
        {day.isSuccess && (
          <span className="text-sm text-muted">
            {sessionCountText(day.data.length)}
          </span>
        )}
      </div>

      {notSaved ? (
        <StateMessage
          icon={WifiOff}
          title="This day isn't saved on this device"
          text="Days you have opened while online are saved here. Connect to the internet to see this one; it appears by itself when you're back online."
        />
      ) : day.isPending ? (
        <ListSkeleton
          label="Loading the day's sessions"
          rows={3}
          cells={["h-10 w-20", "h-10 flex-1", "h-6 w-20"]}
        />
      ) : day.data === undefined || (day.isError && !showsStoredCopy(day)) ? (
        // No data, or a failed refresh that is not just "no connection" (a 500, a 403...): the
        // error. With no connection the copy kept on the device is shown instead.
        <div className="p-5">
          <Alert tone="error" title="We couldn't load this day">
            {day.error.message}
            <Button
              variant="secondary"
              onClick={() => void day.refetch()}
              className="mt-3"
            >
              Try again
            </Button>
          </Alert>
        </div>
      ) : day.data.length === 0 ? (
        <StateMessage
          icon={CalendarX}
          title={
            scope === "mine"
              ? "You have no sessions on this day"
              : "Nothing is scheduled on this day"
          }
          text={
            scope === "mine"
              ? "Pick a day with a dot in the calendar, or switch to Full programme to see the other sessions of your events."
              : "Pick a day with a dot in the calendar."
          }
        />
      ) : (
        <ul>
          {day.data.map((item) => (
            <ScheduleItemRow key={item.id} item={item} now={now} />
          ))}
        </ul>
      )}
    </section>
  );
}
