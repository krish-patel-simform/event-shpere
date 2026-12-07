/**
 * The session a "Polls" tab belongs to, as the speaker, organizer and admin session pages know
 * it. Each page builds this from its own data, so the polls feature never imports the sessions
 * feature.
 */
export type SessionPollContext = {
  sessionId: string;
  sessionTitle: string;
  eventTitle: string;
  /** "Thu 4 Dec 2026 · 10:00–10:45 IST", already formatted. Empty when not scheduled. */
  whenLabel: string;
  /** "Hall B, Level 2", or empty. */
  place: string;
  /** IANA zone the times of the polls are shown in (the event's own zone). */
  timeZone: string;
  /** A cancelled session cannot get new polls (the API answers SESSION_CANCELLED). */
  cancelled?: boolean;
  /**
   * The event is still a draft: a poll can be written but not opened until the event is
   * published (the API answers EVENT_NOT_PUBLISHED).
   */
  eventDraft?: boolean;
  /**
   * The session is still a draft (not scheduled): a poll can be written but not opened until it
   * is scheduled (the API answers SESSION_NOT_SCHEDULED).
   */
  sessionDraft?: boolean;
  /** The session is running now: opening a poll shows it to the room straight away. */
  live?: boolean;
  /** People in the room, to say how many of them voted. */
  roomSize?: number;
};
