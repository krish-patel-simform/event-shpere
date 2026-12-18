import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseBody, parseInput, route } from "@/src/core/http";
import {
  announcementEventParam,
  sendAnnouncementBody,
  sendAnnouncementResultSchema,
} from "@/src/features/announcements";
import { announcementService } from "@/src/features/announcements/server";

// An organizer's announcement to the people registered for ONE event: a title, an optional
// message and an urgent flag. NOTIFICATION_SEND_EVENT is the organizer's; the service then checks
// that the organizer OWNS the event (someone else's event is a 404, never a 403) and that it is
// published and not over (409). The audience is never in the request: it is who holds a ticket.
// 429 when one was just sent for this event (a double click) or the daily pace is used up. The
// answer says how many people were told.
export const POST = route<{ eventId: string }>(
  {
    auth: "signed-in",
    permission: [PERMISSION.NOTIFICATION_SEND_EVENT],
    rateLimit: "user-write",
  },
  async ({ req, params, currentUser }) => {
    const { eventId } = parseInput(announcementEventParam, await params);
    const body = await parseBody(req, sendAnnouncementBody);
    const result = await announcementService.send(eventId, body, currentUser);
    return ok(sendAnnouncementResultSchema.parse(result));
  },
);
