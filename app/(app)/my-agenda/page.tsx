import type { Metadata } from "next";
import { Suspense } from "react";
import { MyAgendaPage } from "@/src/features/agenda";
import { PermissionGate } from "@/src/features/auth";
import { REGISTRATION_ROUTES } from "@/src/features/registrations";

export const metadata: Metadata = { title: "My agenda" };

// Any signed-in attendee or speaker: SCHEDULE_MANAGE is "add or remove sessions in own personal
// schedule" (user and speaker roles). The API checks the same permission and that the agenda is
// the caller's own. The Suspense is needed because the page reads the result Google's callback
// sends it back with (?calendar=..., useSearchParams).
export default function MyAgendaRoute() {
  return (
    <PermissionGate permissions={["SCHEDULE_MANAGE"]}>
      <Suspense>
        <MyAgendaPage
          links={{
            tickets: REGISTRATION_ROUTES.myTickets,
            browseEvents: REGISTRATION_ROUTES.browseEvents,
          }}
        />
      </Suspense>
    </PermissionGate>
  );
}
