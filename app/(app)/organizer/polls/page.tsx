import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { EVENT_ROUTES } from "@/src/features/events";
import { PollsOverview } from "@/src/features/polls";

export const metadata: Metadata = { title: "Polls" };

// Organizers only: POLL_MANAGE_EVENT is "manage polls of the sessions of my own events". A list of
// their events with a row per session; a row opens the session's Polls tab. Loaded from
// GET /api/polls/overview, which checks the same permission and lists only the sessions of the
// organizer's own events.
export default function OrganizerPollsPage() {
  return (
    <PermissionGate permissions={["POLL_MANAGE_EVENT"]}>
      <PollsOverview
        role="organizer"
        emptyAction={{ href: EVENT_ROUTES.list, label: "Go to My Events" }}
      />
    </PermissionGate>
  );
}
