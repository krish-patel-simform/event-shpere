import type { Metadata } from "next";
import { MyAgendaPage } from "@/src/features/agenda";
import { PermissionGate } from "@/src/features/auth";
import { REGISTRATION_ROUTES } from "@/src/features/registrations";

export const metadata: Metadata = { title: "My agenda" };

// Any signed-in attendee or speaker: SCHEDULE_MANAGE is "add or remove sessions in own personal
// schedule" (user and speaker roles). The API checks the same permission and that the agenda is
// the caller's own.
export default function MyAgendaRoute() {
  return (
    <PermissionGate permissions={["SCHEDULE_MANAGE"]}>
      <MyAgendaPage
        links={{
          tickets: REGISTRATION_ROUTES.myTickets,
          browseEvents: REGISTRATION_ROUTES.browseEvents,
        }}
      />
    </PermissionGate>
  );
}
