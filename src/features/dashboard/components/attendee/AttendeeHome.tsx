"use client";

import { useState } from "react";
import { NotificationsCard } from "../NotificationsCard";
import { AttendeeEventsBlock } from "./AttendeeEventsBlock";
import { AttendeeHeroBlock } from "./AttendeeHeroBlock";
import { AttendeeKpisBlock } from "./AttendeeKpisBlock";
import { AttendeeScheduleBlock } from "./AttendeeScheduleBlock";

/**
 * The attendee's dashboard home. Four blocks on live data, each with its own request sent at the
 * same moment (they load in parallel and fail alone): the banner (the event running now, else the
 * next one) and "My events" (one shared request to GET /api/me/registrations), the KPI cards (one
 * request to GET /api/me/dashboard/kpis) and today's schedule (the agenda, GET /api/me/agenda).
 *
 * Layout: the banner, the numbers, then "My events" and "My schedule" side by side at the same
 * height (both fill their cell, so neither leaves a gap), then the notifications in a full row.
 *
 * Notifications have no source yet (the notifications module is not built), so that card stays,
 * empty and marked Static, until it is.
 */
export function AttendeeHome() {
  // The notifications card needs a "now" for its relative times; it has none to print yet.
  const [now] = useState(() => new Date().toISOString());

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <AttendeeHeroBlock />

      <AttendeeKpisBlock />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <AttendeeEventsBlock />
        </div>
        <div className="min-w-0">
          <AttendeeScheduleBlock />
        </div>
      </div>

      <NotificationsCard
        title="Notifications"
        notifications={[]}
        now={now}
        seeAllHref="/notifications"
        isStatic
      />
    </div>
  );
}
