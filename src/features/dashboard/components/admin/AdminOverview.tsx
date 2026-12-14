"use client";

import { ADMIN_DASHBOARD_DEFAULT_PERIOD_DAYS } from "../../schemas/admin-dashboard.schemas";
import { AdminChartsBlock } from "./AdminChartsBlock";
import { AdminKpisBlock } from "./AdminKpisBlock";
import { PendingOrganizersBlock } from "./PendingOrganizersBlock";
import { UpcomingEventsBlock } from "./UpcomingEventsBlock";

/**
 * The admin's dashboard, all on live data. Four blocks, each with its own request sent at the same
 * moment (they load in parallel and fail alone): the KPI cards (one request for all five), the
 * organizer approval queue, the charts (the sign-ups chart and both breakdowns, one request) and
 * the upcoming events.
 */
export function AdminOverview() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Platform overview</h1>
        <p className="mt-1 text-muted">
          Users, organizers and events across EventSphere · last{" "}
          {ADMIN_DASHBOARD_DEFAULT_PERIOD_DAYS} days
        </p>
      </div>

      <AdminKpisBlock />

      <PendingOrganizersBlock />

      <AdminChartsBlock />

      <UpcomingEventsBlock />
    </div>
  );
}
