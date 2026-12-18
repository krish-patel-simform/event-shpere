/** The longest announcement title. The push shows a title up to 120 characters; keep well inside. */
export const ANNOUNCEMENT_TITLE_MAX = 100;

/**
 * The longest message. A push shows at most 300 characters of the text (the rest is cut), so a
 * longer message would reach the in-app list whole but the push only in part.
 */
export const ANNOUNCEMENT_MESSAGE_MAX = 300;

/**
 * After an organizer sends an announcement for an event, the next one for the SAME event waits this
 * long. It stops a double click (or a retry after a slow answer) from telling every attendee twice.
 */
export const ANNOUNCEMENT_COOLDOWN_SECONDS = 15;

/** The most announcements one organizer sends for one event per day: a pace, not a lifetime total. */
export const ANNOUNCEMENT_MAX_PER_EVENT_PER_DAY = 20;
