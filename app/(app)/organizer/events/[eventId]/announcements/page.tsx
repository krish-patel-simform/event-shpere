import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { EventAnnouncements } from "@/src/features/events";

export const metadata: Metadata = { title: "Event announcements" };

// Who may send an announcement: an organizer, for their own events. The server checks the same
// permission and that the organizer owns the event.
export default function EventAnnouncementsPage(
  props: PageProps<"/organizer/events/[eventId]/announcements">,
) {
  return (
    <PermissionGate permissions={["NOTIFICATION_SEND_EVENT"]}>
      {/* params is request data: with cacheComponents it must be read inside Suspense. */}
      <Suspense fallback={null}>
        <AnnouncementsSection params={props.params} />
      </Suspense>
    </PermissionGate>
  );
}

async function AnnouncementsSection({
  params,
}: Pick<PageProps<"/organizer/events/[eventId]/announcements">, "params">) {
  const { eventId } = await params;
  return <EventAnnouncements eventId={eventId} />;
}
