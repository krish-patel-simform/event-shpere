import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { PollsOverview } from "@/src/features/polls";

export const metadata: Metadata = { title: "Polls" };

// Admin only: POLL_MANAGE_ALL is "manage the polls of any session". A list of every event with a
// row per session, and an organizer filter; a row opens the session's Polls tab. Loaded from
// GET /api/polls/overview, which checks the same permission and lists every session.
export default function AdminPollsPage() {
  return (
    <PermissionGate permissions={["POLL_MANAGE_ALL"]}>
      <PollsOverview role="admin" />
    </PermissionGate>
  );
}
