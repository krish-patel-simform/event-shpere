"use client";

import { CalendarX } from "lucide-react";
import { useState } from "react";
import { showsStoredCopy } from "@/src/core/api-client/network-error";
import { dayKey } from "@/src/core/format/india-day";
import { useNow } from "@/src/core/hooks/use-now";
import {
  Alert,
  Button,
  DateBar,
  SegmentedControl,
  StateMessage,
} from "@/src/core/ui";
import { useGetSpeakerScheduleDays } from "../hooks/useGetSpeakerScheduleDays";
import { usePrefetchScheduleDays } from "../hooks/usePrefetchScheduleDays";
import type { ScheduleScope } from "../schemas/speaker-schedule.schemas";
import { clampDay, scheduleWindow } from "../utils/speaker-schedule-display";
import { ScheduleAside } from "./ScheduleAside";
import { ScheduleDayCard } from "./ScheduleDayCard";

const SCOPES = [
  { key: "mine", label: "My items" },
  { key: "programme", label: "Full programme" },
] as const;

function ScheduleSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading your schedule"
      className="animate-pulse space-y-4"
    >
      <div className="h-10 w-80 max-w-full rounded-md bg-surface-subtle" />
      <div className="h-72 rounded-lg bg-surface-subtle" />
      <p className="sr-only">Loading your schedule…</p>
    </div>
  );
}

/**
 * The speaker's "My schedule": a calendar of the sessions they present, one IST day at a time.
 * The calendar marks the days that have sessions (GET /api/me/speaker-schedule/days) and the card
 * below lists the chosen day (GET /api/me/speaker-schedule). "My items" shows only the speaker's
 * own sessions; "Full programme" adds the other speakers' sessions of the same events. The side
 * cards are sample data and say so (Static).
 */
export function SpeakerSchedule() {
  const [scope, setScope] = useState<ScheduleScope>("mine");
  // The day the person picked; until then the calendar opens on the next day with a session.
  const [picked, setPicked] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const now = useNow(60_000);
  const today = dayKey(now.toISOString());

  const days = useGetSpeakerScheduleDays(scope);
  // Save the next days on the device while online, so they open offline without being clicked.
  usePrefetchScheduleDays(scope, days.data, today);

  const window = days.data
    ? scheduleWindow(
        days.data.map((day) => day.date),
        today,
      )
    : null;
  const date = window ? clampDay(picked ?? window.start, window) : null;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">My schedule</h1>
          <p className="text-muted">
            Your sessions, alongside the full event programme. Times in IST.
          </p>
        </div>
        <SegmentedControl
          label="Which sessions to show"
          options={SCOPES}
          value={scope}
          onChange={setScope}
        />
      </header>

      {days.isPending ? (
        <ScheduleSkeleton />
      ) : days.data === undefined ||
        (days.isError && !showsStoredCopy(days)) ? (
        // No data, or a failed refresh that is not just "no connection" (a 500, a 403...): the
        // error. With no connection the copy kept on the device is shown instead.
        <Alert tone="error" title="We couldn't load your schedule">
          {days.error.message}
          <Button
            variant="secondary"
            onClick={() => void days.refetch()}
            className="mt-3"
          >
            Try again
          </Button>
        </Alert>
      ) : window === null || date === null ? null : days.data.length === 0 ? (
        <StateMessage
          icon={CalendarX}
          title="No sessions in your schedule yet"
          text="An organizer adds you to a session, and it shows up here."
          className="rounded-lg border border-line bg-surface"
        />
      ) : (
        <>
          <DateBar
            value={date}
            min={window.min}
            max={window.max}
            today={today}
            markedDays={days.data.map((day) => day.date)}
            markedLabel={
              scope === "mine"
                ? "Has your sessions"
                : "Has sessions in your events"
            }
            open={calendarOpen}
            onOpenChange={setCalendarOpen}
            onChange={setPicked}
          />
          <div className="flex flex-wrap items-start gap-5">
            <ScheduleDayCard date={date} scope={scope} now={now.getTime()} />
            <ScheduleAside
              savedAt={new Date(days.dataUpdatedAt).toISOString()}
              now={now.toISOString()}
            />
          </div>
        </>
      )}
    </div>
  );
}
