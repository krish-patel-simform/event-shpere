import { Plus } from "lucide-react";
import Link from "next/link";
import { buttonStyles } from "@/src/core/ui";
import { EVENT_ROUTES } from "@/src/features/events";
import { OrganizerAnalytics } from "./OrganizerAnalytics";
import { OrganizerChartBlock } from "./OrganizerChartBlock";
import { OrganizerEventsBlock } from "./OrganizerEventsBlock";
import { OrganizerKpisBlock } from "./OrganizerKpisBlock";
import { OrganizerRefreshButton } from "./OrganizerRefreshButton";
import { PublishReadinessBlock } from "./PublishReadinessBlock";

/**
 * An approved organizer's dashboard home, all on live data. Four blocks, each with its own request
 * sent at the same moment (they load in parallel and fail alone): the KPI cards (one request for
 * all of them), registrations per day, "Ready to publish?" (the checklist of the draft closest to
 * launch) and "My events" ranked by registrations. Below them the analytics: ticket sales,
 * attendance and poll participation for a chosen period, each with its own request. "Refresh"
 * reads all of it again.
 */
export function OrganizerHome() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Organizer dashboard</h1>
          <p className="mt-1 text-muted">
            Your events and how many people have registered.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <OrganizerRefreshButton />
          <Link
            href={EVENT_ROUTES.new}
            className={buttonStyles({ variant: "primary" })}
          >
            <Plus aria-hidden="true" className="size-4" />
            Create event
          </Link>
        </div>
      </div>

      <OrganizerKpisBlock />

      {/* The two cards share a row: the chart stretches to the height of the checklist. */}
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-3">
          <OrganizerChartBlock />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <PublishReadinessBlock />
        </div>
      </div>

      <OrganizerEventsBlock />

      <OrganizerAnalytics />
    </div>
  );
}
