import type {
  OverviewEventDto,
  OverviewSessionDto,
  PollOverviewMeta,
} from "../schemas/polls-overview.schemas";

// Data only the tests use: what GET /api/polls/overview answers, in the shape of the API (ISO times
// and the event's zone), so a test of the screen or of the mapper starts from the real contract.

export const KINETIC = {
  id: "9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c01",
  name: "Kinetic Events",
};
export const ORBIT = {
  id: "9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c02",
  name: "Orbit Community",
};

export const SUMMIT_ID = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01";
export const DATA_ID = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e02";
export const KEYNOTE_ID = "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f01";
export const HANDS_ON_ID = "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f02";
export const DATA_TALK_ID = "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f03";
export const OPEN_POLL_ID = "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a01";

export const RENDERING =
  "Which rendering strategy do you use most in production?";

const session = (
  id: string,
  title: string,
  over: Partial<OverviewSessionDto> = {},
): OverviewSessionDto => ({
  id,
  title,
  status: "upcoming",
  startAt: "2026-12-03T04:30:00.000Z",
  endAt: "2026-12-03T05:15:00.000Z",
  hallName: "Hall B",
  speakers: ["Ananya Rao", "Vikram Mehta"],
  polls: { open: 0, closed: 0, draft: 0 },
  votes: 0,
  reach: null,
  roomSize: 0,
  openPoll: null,
  ...over,
});

/** A live session with five polls, one of them open. */
export const keynote = session(KEYNOTE_ID, "Opening Keynote", {
  status: "live",
  polls: { open: 1, closed: 2, draft: 2 },
  votes: 532,
  reach: 81,
  roomSize: 231,
  openPoll: {
    id: OPEN_POLL_ID,
    question: RENDERING,
    votes: 186,
    openedAt: "2026-12-03T04:42:00.000Z",
  },
});

/** An upcoming session that has no poll yet. */
export const handsOn = session(
  HANDS_ON_ID,
  "Hands-on: Type-safe APIs with TypeScript and Zod",
  { hallName: null, speakers: [] },
);

export const summit: OverviewEventDto = {
  id: SUMMIT_ID,
  title: "Product Engineering Summit 2026",
  status: "live",
  startAt: "2026-12-03T03:30:00.000Z",
  endAt: "2026-12-05T12:30:00.000Z",
  timezone: "Asia/Kolkata",
  venue: { name: "Convention Centre", city: "Pune" },
  organizer: KINETIC,
  sessions: [keynote, handsOn],
};

export const dataDay: OverviewEventDto = {
  id: DATA_ID,
  title: "Data Engineering Day",
  status: "ended",
  startAt: "2026-06-14T03:30:00.000Z",
  endAt: "2026-06-14T12:30:00.000Z",
  timezone: "Asia/Kolkata",
  venue: null,
  organizer: ORBIT,
  sessions: [
    session(DATA_TALK_ID, "Streaming at scale", {
      status: "ended",
      polls: { open: 0, closed: 2, draft: 0 },
      votes: 300,
      reach: 70,
      roomSize: 250,
    }),
  ],
};

export const overviewMeta = (
  over: Partial<PollOverviewMeta> = {},
): PollOverviewMeta => ({
  page: 1,
  pageSize: 5,
  total: 2,
  // The tabs overlap: the keynote (live) and the data talk (over) each have closed polls.
  counts: { all: 3, live: 1, upcoming: 1, closed: 2 },
  totals: {
    events: 2,
    eventsUsingPolls: 2,
    eventsWithOpenPoll: 1,
    organizers: 2,
    sessions: 3,
    sessionsWithPolls: 2,
    sessionsWithOpenPoll: 1,
    liveSessions: 1,
    polls: 7,
    openPolls: 1,
    votes: 832,
    averageReach: 76,
  },
  events: [
    { id: DATA_ID, title: "Data Engineering Day" },
    { id: SUMMIT_ID, title: "Product Engineering Summit 2026" },
  ],
  ...over,
});

export const overviewAnswer = (
  items: OverviewEventDto[],
  meta: Partial<PollOverviewMeta> = {},
) => ({ items, meta: overviewMeta({ total: items.length, ...meta }) });
