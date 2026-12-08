import { route } from "@/src/core/http";
import { AGENDA_ROUTES } from "@/src/features/agenda";
import { calendarService } from "@/src/features/calendar/server";

// GET: where Google sends the person back after the consent screen (?code & ?state, or ?error
// when they said no). PUBLIC on purpose: this is a plain browser navigation from Google, where an
// expired 15-minute login cannot be renewed (the refresh cookie is not sent to this path), so
// asking for a login here would answer "Sign in required" instead of the agenda. Whose connection
// this is comes from the one-time `state` instead: a long random value that startConnect saved in
// Redis for a signed-in user (POST /api/google/connect), used once and valid for 10 minutes. The
// worst a forged callback can do is attach the forger's own Google account to the forger's own
// user. Counted by IP, with the strict budget of the other public routes that change data.
//
// It answers with a redirect, not JSON, because the caller is a browser: back to the agenda with
// ?calendar=<connected|denied|failed|no_calendar_access>. Only those words are sent back, never
// Google's own error text.
export const GET = route(
  { auth: "public", rateLimit: "auth-ip" },
  async ({ req }) => {
    const result = await calendarService.completeConnect(
      req.nextUrl.searchParams,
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
