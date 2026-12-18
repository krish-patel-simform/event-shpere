// What the service worker does with a push message, as plain code with no browser and no Serwist, so
// every rule can be unit-tested (the same idea as sw-routes.ts). app/sw.ts only connects it to the
// `push` and `notificationclick` events.
//
// The worker runs when no tab is open and receives whatever the push service hands it, so it trusts
// nothing: the message is checked field by field, and the link is only ever a path on our own site.

/**
 * The message the server sends (it builds one per device in the push worker). It holds the text
 * the person will read and where a click goes: the same title, text and link the in-app
 * notification has. It is encrypted on its way to the device.
 */
export type PushPayload = {
  /** Which notification this is. Used as the notification's `tag`, so one never shows twice. */
  notificationId: string;
  title: string;
  body: string;
  /** An in-app path ("/my-tickets/…"). Checked again by `safeTargetPath` before it is opened. */
  url: string;
};

/** Where a click goes when the message has no usable link: the notification center. */
export const FALLBACK_PUSH_PATH = "/notifications";

/**
 * Shown when a push arrives with no readable message. Chrome requires every push to show
 * something (a page that receives one and shows nothing gets a generic "updated in the background"
 * notice instead), so an empty or broken message still shows this.
 */
export const GENERIC_PUSH_PAYLOAD: PushPayload = {
  notificationId: "eventsphere-generic",
  title: "EventSphere",
  body: "You have a new notification.",
  url: FALLBACK_PUSH_PATH,
};

/**
 * The message as the server sent it, or null when it is not one: not an object, or without a
 * notification id or a title. Only the four fields are kept; anything else is dropped. `body` and
 * `url` may be missing (empty text, the notification center); their type is still checked.
 */
export function parsePushPayload(raw: unknown): PushPayload | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { notificationId, title, body, url } = raw as Record<string, unknown>;

  if (typeof notificationId !== "string" || notificationId === "") return null;
  if (typeof title !== "string" || title.trim() === "") return null;
  if (body !== undefined && typeof body !== "string") return null;
  if (url !== undefined && typeof url !== "string") return null;

  return {
    notificationId,
    title,
    body: body ?? "",
    url: url ?? FALLBACK_PUSH_PATH,
  };
}

/**
 * A path on this site that is safe to open, or the notification center. A click opens a window, so
 * an address from outside must never get through, whatever the message says:
 *  - it must start with ONE slash ("//host" and "/\host" mean another site to a browser),
 *  - it must still be on our own origin once the browser has read it (this also catches tricks
 *    such as a tab or a line break hidden in the middle of "//"),
 *  - it must not be an API route (a link in a notification is a page, never a request).
 */
export function safeTargetPath(raw: unknown, origin: string): string {
  if (typeof raw !== "string") return FALLBACK_PUSH_PATH;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return FALLBACK_PUSH_PATH;
  }

  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return FALLBACK_PUSH_PATH;
  }
  if (url.origin !== origin) return FALLBACK_PUSH_PATH;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
    return FALLBACK_PUSH_PATH;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** What `showNotification` is given besides the title. */
export type PushNotificationOptions = {
  body: string;
  /** A notification with the same tag replaces the earlier one instead of stacking. */
  tag: string;
  icon: string;
  /** What `notificationclick` reads back: where to go. Already checked. */
  data: { url: string };
};

/** The title and options for `registration.showNotification`, from a checked message. */
export function pushNotificationOptions(
  payload: PushPayload,
  origin: string,
): { title: string; options: PushNotificationOptions } {
  return {
    title: payload.title,
    options: {
      body: payload.body,
      tag: payload.notificationId,
      icon: "/icons/icon-192.png",
      data: { url: safeTargetPath(payload.url, origin) },
    },
  };
}

/** Where a click on a shown notification goes: its stored link, checked once more. */
export function clickTargetPath(data: unknown, origin: string): string {
  const url =
    typeof data === "object" && data !== null
      ? (data as { url?: unknown }).url
      : undefined;
  return safeTargetPath(url, origin);
}
