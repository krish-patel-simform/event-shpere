import type { Metadata } from "next";
import { BuildAgendaPage } from "@/src/features/agenda";
import { AUTH_ROUTES, PermissionGate } from "@/src/features/auth";
import { REGISTRATION_ROUTES } from "@/src/features/registrations";

export const metadata: Metadata = { title: "Build your agenda" };

// Same permission as My agenda: SCHEDULE_MANAGE (own personal schedule). Shows sample data until
// the agenda API exists.
export default function BuildAgendaRoute() {
  return (
    <PermissionGate permissions={["SCHEDULE_MANAGE"]}>
      <BuildAgendaPage
        links={{
          tickets: REGISTRATION_ROUTES.myTickets,
          browseEvents: REGISTRATION_ROUTES.browseEvents,
          signIn: AUTH_ROUTES.login,
          signUp: AUTH_ROUTES.signup,
        }}
      />
    </PermissionGate>
  );
}
