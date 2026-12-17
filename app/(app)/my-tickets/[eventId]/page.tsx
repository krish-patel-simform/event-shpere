import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { MyTicketView } from "@/src/features/registrations";

export const metadata: Metadata = { title: "Your ticket" };

// The page of ONE ticket, opened from a notification or a "you are registered" screen. Attendees
// (roles user and speaker): REGISTRATION_VIEW_OWN. A guest sees "log in"; an organizer or admin
// (no attendee permissions) sees "no access". The API checks the same permission and only ever
// reads the caller's own ticket. `params` is a Promise in this Next.js version.
export default async function MyTicketPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  return (
    <PermissionGate permissions={["REGISTRATION_VIEW_OWN"]}>
      <MyTicketView eventId={eventId} />
    </PermissionGate>
  );
}
