import type { Metadata } from "next";
import { BuildAgendaPage } from "@/src/features/agenda";
import { PermissionGate } from "@/src/features/auth";
import { REGISTRATION_ROUTES } from "@/src/features/registrations";

export const metadata: Metadata = { title: "Build your agenda" };

// Same permission as My agenda: SCHEDULE_MANAGE (own personal schedule).
export default function BuildAgendaRoute() {
  return (
    <PermissionGate permissions={["SCHEDULE_MANAGE"]}>
      <BuildAgendaPage
        links={{
          tickets: REGISTRATION_ROUTES.myTickets,
          browseEvents: REGISTRATION_ROUTES.browseEvents,
        }}
      />
    </PermissionGate>
  );
}
