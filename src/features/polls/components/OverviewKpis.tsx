import type { ReactNode } from "react";
import { Kpi } from "@/src/core/ui";
import type { OverviewTotalsDto } from "../schemas/polls-overview.schemas";
import type { OverviewRole } from "../types/polls-overview.types";
import { plural } from "../utils/polls-overview";

/**
 * The three count cards at the top of the overview. They change with the role, because each role
 * asks a different question: an organizer "what is happening in my events?", an admin "who on the
 * platform uses polls?". The figures come from the API (over every session in reach, not only the
 * page's events).
 */
export function OverviewKpis({
  role,
  totals,
}: {
  role: OverviewRole;
  totals: OverviewTotalsDto;
}) {
  // The organizer and the speaker ask the same question ("what is happening in mine?"); only the
  // admin asks "who on the platform uses polls?".
  if (role !== "admin") {
    return (
      <Grid>
        <Kpi
          label="Open polls now"
          value={totals.openPolls}
          note={`in ${plural(totals.sessionsWithOpenPoll, "live session")} · ${plural(totals.eventsWithOpenPoll, "event")}`}
        />
        <Kpi
          label="Votes collected"
          value={totals.votes}
          note={`across ${plural(totals.polls, "poll")} in ${plural(totals.events, "event")}`}
        />
        <Kpi
          label="Average reach"
          value={totals.averageReach === null ? "—" : `${totals.averageReach}%`}
          note="of people present who voted"
        />
      </Grid>
    );
  }

  return (
    <Grid>
      <Kpi
        label="Open polls now"
        value={totals.openPolls}
        note={`in ${plural(totals.eventsWithOpenPoll, "event")}`}
      />
      <Kpi
        label="Votes collected"
        value={totals.votes}
        note={`across ${plural(totals.polls, "poll")}`}
      />
      <Kpi
        label="Events using polls"
        value={totals.eventsUsingPolls}
        note={`of ${plural(totals.events, "event")} · ${plural(totals.organizers, "organizer")}`}
      />
    </Grid>
  );
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-3">{children}</div>;
}
