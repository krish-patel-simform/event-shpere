import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  mySessionDetailSchema,
  mySessionParams,
} from "@/src/features/sessions";
import { mySessionService } from "@/src/features/sessions/server";

// One of the signed-in speaker's own sessions, for its page: the facts, everyone presenting, the
// seats, the last 7 days of bookings and, once it is over, how many people checked in.
// SPEAKER_MANAGE_OWN is checked by the wrapper. A session that is not theirs, or does not exist,
// is a 404 (never a 403), so its existence is not revealed. Per person, so never cached.
export const GET = route<{ sessionId: string }>(
  { permission: [PERMISSION.SPEAKER_MANAGE_OWN], rateLimit: "user-read" },
  async ({ params, currentUser }) => {
    const { sessionId } = parseInput(mySessionParams, await params);
    const session = await mySessionService.getMySession(sessionId, currentUser);
    return ok(mySessionDetailSchema.parse(session), {
      headers: PER_USER_HEADERS,
    });
  },
);
