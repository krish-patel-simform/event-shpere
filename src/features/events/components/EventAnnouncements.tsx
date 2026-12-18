"use client";

import { AnnouncementComposer } from "@/src/features/announcements";
import type { EventOverviewData } from "../types/event-manage.types";
import { EventLoader } from "./EventLoader";
import { EventPageHeader } from "./EventPageHeader";

/**
 * The Announcements tab of one event (URL …/announcements), for its organizer: the event's header
 * and tabs, then the announcements feature's form. Who is told (everyone registered) and who may
 * send (the organizer who owns the event) are decided on the server.
 */
export function EventAnnouncements({ eventId }: { eventId: string }) {
  return (
    <EventLoader eventId={eventId}>
      {(overview) => <AnnouncementsPage overview={overview} />}
    </EventLoader>
  );
}

function AnnouncementsPage({ overview }: { overview: EventOverviewData }) {
  const { event } = overview;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <EventPageHeader overview={overview} current="announcements" />

      <div>
        <h2 className="text-lg font-semibold">Announcements</h2>
        <p className="text-muted">
          Send a short message to everyone registered for this event. It shows
          in their notification center and as a push notification.
        </p>
      </div>

      <AnnouncementComposer
        eventId={event.id}
        status={event.status}
        registered={event.registered}
      />
    </div>
  );
}
