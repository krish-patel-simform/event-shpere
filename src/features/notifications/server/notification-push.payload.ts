import "server-only";
import {
  FALLBACK_PUSH_PATH,
  type PushPayload,
} from "../../../core/pwa/push-payload";
import type { NotificationDto } from "../schemas/notification.schema";

// Builds the message the service worker shows (the shape is PushPayload, read by app/sw.ts): the
// same title, text and link the in-app notification has. Built here, by the push worker, from the
// notification the database holds: the job itself never carries any text.

/**
 * A title or text this long is cut by the phone anyway. The two limits also keep the message under
 * PUSH_MAX_PAYLOAD_BYTES whatever the characters are: at most 420 characters, each at worst 6
 * bytes once written as JSON (a control character becomes "\u0001"), is about 2.5 KB, and the id
 * and the link add a few hundred bytes. So there is no size check to run here.
 */
const TITLE_MAX_CHARS = 120;
const BODY_MAX_CHARS = 300;

/** At most `max` characters (whole characters, never half of an emoji), ending in "…" when cut. */
function truncate(text: string, max: number): string {
  if (max <= 0) return "";
  const characters = Array.from(text);
  if (characters.length <= max) return text;
  return `${characters
    .slice(0, max - 1)
    .join("")
    .trimEnd()}…`;
}

/** The message for one notification: its id, the title and text cut to length, and its link. */
export function buildPushPayload(notification: NotificationDto): PushPayload {
  return {
    notificationId: notification.id,
    title: truncate(notification.title, TITLE_MAX_CHARS),
    body: truncate(notification.body, BODY_MAX_CHARS),
    url: notification.action?.href ?? FALLBACK_PUSH_PATH,
  };
}
