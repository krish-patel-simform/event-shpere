// The polls overview pages (organizer, admin): the events with their sessions and, for each
// session, how many polls it has and what they collected. Only numbers: the polls themselves, their
// options and their results are on the session's own Polls tab. These are the labels the screens
// draw: the API answers with ISO times, and `toOverviewEvents` turns them into this shape.

/** Who is looking: the words and the links change, the data comes from the same API. */
export type OverviewRole = "organizer" | "admin" | "speaker";

/** Where an event or a session stands in time. */
export type OverviewStatus = "live" | "upcoming" | "ended";

export type OverviewPollCounts = {
  open: number;
  closed: number;
  draft: number;
};

/** The one poll a session has open right now, for the "Live now" strip. */
export type OverviewOpenPoll = {
  id: string;
  question: string;
  votes: number;
  /** "Opened 10:12", already formatted. */
  openedLabel: string;
};

export type OverviewSession = {
  id: string;
  title: string;
  /** "Ananya Rao, Vikram Mehta". */
  speakers: string;
  /** "Hall B". */
  place: string;
  status: OverviewStatus;
  /** "Wed 3 · 10:00–10:45", already formatted. */
  whenLabel: string;
  polls: OverviewPollCounts;
  /** Votes collected over all its polls; null when there are none yet. */
  votes: number | null;
  /** Percent of the people in the room who voted, 0 to 100; null when nothing was voted yet. */
  reach: number | null;
  /** People in the session room, to say how many of them voted. */
  roomSize: number | null;
  openPoll: OverviewOpenPoll | null;
};

export type OverviewOrganizer = { id: string; name: string };

export type OverviewEvent = {
  id: string;
  title: string;
  /** "03" and "DEC", for the date block. */
  day: string;
  month: string;
  /** "Wed 3 – Fri 5 Dec 2026". */
  dates: string;
  venue: string;
  status: OverviewStatus;
  /** Who runs the event. Shown on the admin's page only. */
  organizer: OverviewOrganizer | null;
  sessions: OverviewSession[];
};

/**
 * The tab: by the session's time (live, upcoming) or by its polls (closed = at least one closed
 * poll). The badge on a card and a row (`OverviewStatus`) is always about time.
 */
export type OverviewSessionFilter = "all" | "live" | "upcoming" | "closed";

export type OverviewFilters = {
  status: OverviewSessionFilter;
  /** "all" or an event id. */
  eventId: string;
  /** "all" or an organizer id (admin only). */
  organizerId: string;
};
