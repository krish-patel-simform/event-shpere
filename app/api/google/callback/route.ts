import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { route } from "@/src/core/http";
import { AGENDA_ROUTES } from "@/src/features/agenda";
import { calendarService } from "@/src/features/calendar/server";

// GET: where Google sends the person back after the consent screen (?code & ?state, or ?error
// when they said no). Whose connection this is comes from the login, and the service checks the
// one-time `state` belongs to that same user. It answers with a redirect, not JSON, because the
// caller is a browser: back to the agenda with ?calendar=<connected|denied|failed|no_calendar_access>.
// Only those words are sent back, never Google's own error text.
export const GET = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-write" },
  async ({ req, currentUser }) => {
    const result = await calendarService.completeConnect(
      req.nextUrl.searchParams,
      currentUser,
    );
    const target = new URL(AGENDA_ROUTES.mine, req.nextUrl.origin);
    target.searchParams.set("calendar", result);
    // Not Response.redirect(): its headers cannot be changed, and route() adds x-request-id.
    return new Response(null, {
      status: 303,
      headers: { Location: target.href, "Cache-Control": "no-store" },
    });
  },
);
