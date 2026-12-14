import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { PollsOverview } from "@/src/features/polls";
import { SESSION_ROUTES } from "@/src/features/sessions";

export const metadata: Metadata = { title: "Polls" };

// Speakers only: POLL_MANAGE_ASSIGNED is "manage the polls of the sessions I present". A list of the
// events they speak at with a row per session; a row opens the session's own page on its Polls tab.
// Loaded from GET /api/polls/overview, which checks the same permission and lists only the sessions
// linked to the signed-in speaker.
export default function SpeakerPollsPage() {
  return (
    <PermissionGate permissions={["POLL_MANAGE_ASSIGNED"]}>
      <PollsOverview
        role="speaker"
        emptyAction={{ href: SESSION_ROUTES.list, label: "Go to My sessions" }}
      />
    </PermissionGate>
  );
}
