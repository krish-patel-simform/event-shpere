import type {
  OverviewEvent,
  OverviewPollCounts,
  OverviewRole,
  OverviewSession,
  OverviewStatus,
} from "../types/polls-overview.types";

// Sample data for the polls overview pages: the same events and numbers as the design. Replace it
// with the answer of the overview API when that is wired. The ids are made up, so an organizer's or
// an admin's row opens a "not found" until the API is wired.

const KINETIC = { id: "org-kinetic", name: "Kinetic Events" };
const ORBIT = { id: "org-orbit", name: "Orbit Community" };
const CLOUDNINE = { id: "org-cloudnine", name: "Cloudnine Meetups" };
const BRIGHTSIDE = { id: "org-brightside", name: "Brightside Events" };

const counts = (
  open: number,
  closed: number,
  draft: number,
): OverviewPollCounts => ({ open, closed, draft });

type SessionSpec = {
  id: string;
  title: string;
  speakers: string;
  place: string;
  status: OverviewStatus;
  whenLabel: string;
  polls: OverviewPollCounts;
  votes?: number;
  reach?: number;
  roomSize?: number;
  /** Question and votes of the open poll, when the session has one. */
  open?: { id: string; question: string; votes: number; openedLabel: string };
};

function session(spec: SessionSpec): OverviewSession {
  return {
    id: spec.id,
    title: spec.title,
    speakers: spec.speakers,
    place: spec.place,
    status: spec.status,
    whenLabel: spec.whenLabel,
    polls: spec.polls,
    votes: spec.votes ?? null,
    reach: spec.reach ?? null,
    roomSize: spec.roomSize ?? null,
    openPoll: spec.open ?? null,
  };
}

const SCALING: SessionSpec = {
  id: "a1f3c9d2-1b7e-4c55-9a10-5d2f6e8b0a01",
  title: "Scaling Next.js Applications: Lessons from Production",
  speakers: "Ananya Rao, Vikram Mehta",
  place: "Hall B",
  status: "live",
  whenLabel: "Today · 10:00–10:45",
  polls: counts(1, 2, 2),
  votes: 532,
  reach: 92,
  roomSize: 231,
  open: {
    id: "sp-rendering",
    question: "Which rendering strategy do you use most in production?",
    votes: 186,
    openedLabel: "Opened 10:12",
  },
};

const HANDS_ON: SessionSpec = {
  id: "a1f3c9d2-1b7e-4c55-9a10-5d2f6e8b0a02",
  title: "Hands-on: Type-safe APIs with TypeScript and Zod",
  speakers: "Ananya Rao",
  place: "Lab 3",
  status: "upcoming",
  whenLabel: "Today · 14:00–16:00",
  polls: counts(0, 0, 0),
};

const SUMMIT_BASE = {
  id: "evt-summit",
  title: "Product Engineering Summit 2026",
  day: "03",
  month: "DEC",
  dates: "Wed 3 – Fri 5 Dec 2026",
  venue: "Convention Centre, Pune",
  status: "live" as const,
};

const KEYNOTE: SessionSpec = {
  id: "ses-keynote",
  title: "Opening Keynote: The State of Product Engineering",
  speakers: "Meera Joshi",
  place: "Main Hall",
  status: "live",
  whenLabel: "Today · 09:30–10:30",
  polls: counts(0, 2, 1),
  votes: 588,
  reach: 76,
  roomSize: 420,
};

const DEVEX: SessionSpec = {
  id: "ses-devex",
  title: "Measuring Developer Experience",
  speakers: "Arjun Nair",
  place: "Hall A",
  status: "live",
  whenLabel: "Today · 10:00–10:45",
  polls: counts(0, 1, 1),
  votes: 187,
  reach: 83,
  roomSize: 225,
};

const TABLES: SessionSpec = {
  id: "ses-tables",
  title: "Designing Accessible Data Tables",
  speakers: "Meera Joshi",
  place: "Hall A",
  status: "upcoming",
  whenLabel: "Today · 11:30–12:15",
  polls: counts(0, 0, 1),
};

const PLATFORM: SessionSpec = {
  id: "ses-platform",
  title: "Platform Teams at Scale",
  speakers: "Priya Kulkarni, Arjun Nair, Karan Iyer",
  place: "Main Hall",
  status: "upcoming",
  whenLabel: "Thu 4 Dec · 11:00–12:00",
  polls: counts(0, 0, 2),
};

const DESIGN_DAY_BASE = {
  id: "evt-design",
  title: "Design Systems Engineering Day",
  day: "14",
  month: "NOV",
  dates: "Fri 14 Nov 2026",
  venue: "Hybrid",
  status: "ended" as const,
};

const TOKENS: SessionSpec = {
  id: "ses-tokens",
  title: "Design Tokens at Scale",
  speakers: "Vikram Mehta",
  place: "Online",
  status: "ended",
  whenLabel: "Fri 14 Nov · 11:00–11:45",
  polls: counts(0, 3, 0),
  votes: 504,
  reach: 81,
  roomSize: 180,
};

const THEMES: SessionSpec = {
  id: "ses-themes",
  title: "Theming Without Tears",
  speakers: "Sana Qureshi",
  place: "Online",
  status: "ended",
  whenLabel: "Fri 14 Nov · 13:00–13:45",
  polls: counts(0, 3, 0),
  votes: 338,
  reach: 70,
  roomSize: 160,
};

const ADMIN_SAMPLE: OverviewEvent[] = [
  {
    ...SUMMIT_BASE,
    organizer: KINETIC,
    sessions: [
      session(KEYNOTE),
      session(SCALING),
      session(DEVEX),
      session(TABLES),
      session(HANDS_ON),
      session(PLATFORM),
    ],
  },
  {
    id: "evt-data",
    title: "Data Engineering Conference 2027",
    day: "09",
    month: "JAN",
    dates: "Sat 9 – Sun 10 Jan 2027",
    venue: "Exhibition Grounds, Pune",
    status: "upcoming",
    organizer: ORBIT,
    sessions: [
      session({
        id: "ses-lakehouse",
        title: "Lakehouse in Practice",
        speakers: "Rohan Desai",
        place: "Hall 1",
        status: "upcoming",
        whenLabel: "Sat 9 Jan · 10:00–10:45",
        polls: counts(0, 0, 2),
      }),
      session({
        id: "ses-streaming",
        title: "Streaming at a Million Events a Second",
        speakers: "Neha Kapoor",
        place: "Hall 2",
        status: "upcoming",
        whenLabel: "Sat 9 Jan · 11:30–12:15",
        polls: counts(0, 0, 1),
      }),
      session({
        id: "ses-quality",
        title: "Data Quality as Code",
        speakers: "Rohan Desai",
        place: "Hall 1",
        status: "upcoming",
        whenLabel: "Sun 10 Jan · 10:00–10:45",
        polls: counts(0, 0, 1),
      }),
    ],
  },
  {
    id: "evt-cloud",
    title: "Cloud Native Engineering Meetup",
    day: "21",
    month: "NOV",
    dates: "Fri 21 Nov 2026",
    venue: "Co-working Hub, Pune",
    status: "ended",
    organizer: CLOUDNINE,
    sessions: [
      session({
        id: "ses-k8s",
        title: "Kubernetes Without the Pain",
        speakers: "Isha Verma",
        place: "Room A",
        status: "ended",
        whenLabel: "Fri 21 Nov · 18:00–18:40",
        polls: counts(0, 2, 0),
        votes: 301,
        reach: 74,
        roomSize: 120,
      }),
      session({
        id: "ses-gitops",
        title: "GitOps in Anger",
        speakers: "Manav Shah",
        place: "Room A",
        status: "ended",
        whenLabel: "Fri 21 Nov · 18:50–19:30",
        polls: counts(0, 1, 0),
        votes: 140,
        reach: 66,
        roomSize: 120,
      }),
      session({
        id: "ses-observe",
        title: "Observability on a Budget",
        speakers: "Isha Verma",
        place: "Room B",
        status: "ended",
        whenLabel: "Fri 21 Nov · 19:40–20:15",
        polls: counts(0, 1, 0),
        votes: 171,
        reach: 79,
        roomSize: 100,
      }),
    ],
  },
  {
    ...DESIGN_DAY_BASE,
    organizer: KINETIC,
    sessions: [session(TOKENS), session(THEMES)],
  },
  {
    id: "evt-futures",
    title: "Frontend Futures 2026",
    day: "14",
    month: "SEP",
    dates: "Mon 14 Sep 2026",
    venue: "Convention Centre, Pune",
    status: "ended",
    organizer: BRIGHTSIDE,
    sessions: [
      session({
        id: "ses-signals",
        title: "Signals Everywhere",
        speakers: "Kavya Menon",
        place: "Main Hall",
        status: "ended",
        whenLabel: "Mon 14 Sep · 10:00–10:45",
        polls: counts(0, 6, 0),
        votes: 1_820,
        reach: 88,
        roomSize: 400,
      }),
      session({
        id: "ses-rsc",
        title: "Server Components, a Year Later",
        speakers: "Arjun Nair",
        place: "Hall B",
        status: "ended",
        whenLabel: "Mon 14 Sep · 11:30–12:15",
        polls: counts(0, 5, 0),
        votes: 1_140,
        reach: 72,
        roomSize: 300,
      }),
    ],
  },
];

/** The organizer sees only the events they run. */
const ORGANIZER_SAMPLE: OverviewEvent[] = ADMIN_SAMPLE.filter(
  (event) => event.organizer?.id === KINETIC.id,
);

export function sampleOverview(role: OverviewRole): OverviewEvent[] {
  return role === "admin" ? ADMIN_SAMPLE : ORGANIZER_SAMPLE;
}
