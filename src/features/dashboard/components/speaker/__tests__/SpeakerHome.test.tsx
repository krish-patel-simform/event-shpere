/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../../core/api-client/base-api.service";
import type { MySessionDto, MySessionsMeta } from "../../../../sessions";
import { sessionApiService } from "../../../../sessions/api/session-api.service";
import { speakerDashboardApiService } from "../../../api/speaker-dashboard-api.service";
import type {
  SpeakerKpisDto,
  SpeakerRegistrationsChartDto,
  SpeakerTodoDto,
} from "../../../schemas/speaker-dashboard.schemas";
import { SpeakerHome } from "../SpeakerHome";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));

// The signed-in user was loaded by the dashboard shell; here only the first name matters.
jest.mock("@/src/features/auth", () => ({
  ...jest.requireActual("@/src/features/auth"),
  useMe: () => ({ data: { firstName: "Ananya" } }),
}));

jest.mock("../../../api/speaker-dashboard-api.service", () => ({
  speakerDashboardApiService: {
    getKpis: jest.fn(),
    getRegistrationsChart: jest.fn(),
    getTodos: jest.fn(),
  },
}));
jest.mock("../../../../sessions/api/session-api.service", () => ({
  sessionApiService: { listMine: jest.fn() },
}));
const api = jest.mocked(speakerDashboardApiService);
const sessionsApi = jest.mocked(sessionApiService);

// "Now" is a Monday, 14 December 2026, 15:30 in India. Only the clock is faked: timers stay real,
// so React Query and the test's own waiting still work.
const NOW = new Date("2026-12-14T10:00:00Z");
const REAL_TIMERS = [
  "hrtime",
  "nextTick",
  "performance",
  "queueMicrotask",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "requestIdleCallback",
  "cancelIdleCallback",
  "setImmediate",
  "clearImmediate",
  "setInterval",
  "clearInterval",
  "setTimeout",
  "clearTimeout",
] as const;

const NEXT_ID = "e3b1c9d0-7a52-4f1e-8c34-5b2a9d6f0a01";
const WORKSHOP_ID = "e3b1c9d0-7a52-4f1e-8c34-5b2a9d6f0a02";
const ONLINE_ID = "e3b1c9d0-7a52-4f1e-8c34-5b2a9d6f0a03";

const event: MySessionDto["event"] = {
  id: "b8e2d4f6-9c31-4a7b-8e50-1d3f5a7c9b01",
  slug: "product-engineering-summit-2026",
  title: "Product Engineering Summit 2026",
  timezone: "Asia/Kolkata",
  status: "published",
};
const baseSession: MySessionDto = {
  id: NEXT_ID,
  title: "Scaling Next.js Applications",
  type: "talk",
  mode: "in_person",
  status: "scheduled",
  startAt: "2026-12-18T04:30:00.000Z",
  endAt: "2026-12-18T05:15:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  price: 0,
  hallName: "Hall B",
  registrations: { registered: 248, capacity: 300 },
  event,
};
const sessions: MySessionDto[] = [
  baseSession,
  {
    ...baseSession,
    id: WORKSHOP_ID,
    title: "Hands-on: Type-safe APIs",
    type: "workshop",
    startAt: "2026-12-18T08:30:00.000Z",
    endAt: "2026-12-18T10:30:00.000Z",
    hallName: "Lab 3",
    registrations: { registered: 38, capacity: 40 },
  },
  {
    ...baseSession,
    id: ONLINE_ID,
    title: "Offline-first Event Apps",
    mode: "online",
    startAt: "2026-12-19T06:00:00.000Z",
    endAt: "2026-12-19T07:00:00.000Z",
    hallName: null,
    registrations: { registered: 12, capacity: null },
  },
];
const meta: MySessionsMeta = {
  page: 1,
  pageSize: 5,
  total: 3,
  counts: { all: 4, scheduled: 3, draft: 1, cancelled: 0, past: 0 },
  events: [],
};

const kpis: SpeakerKpisDto = {
  upcomingSessions: 3,
  draftSessions: 1,
  registrations: 642,
  registrationsThisWeek: 58,
};
const chart: SpeakerRegistrationsChartDto = {
  days: [
    { date: "2026-12-12", total: 612 },
    { date: "2026-12-13", total: 630 },
    { date: "2026-12-14", total: 642 },
  ],
};
const todos: SpeakerTodoDto[] = [
  { kind: "complete_profile" },
  {
    kind: "prepare_poll",
    sessionId: WORKSHOP_ID,
    sessionTitle: "Hands-on: Type-safe APIs",
    startAt: "2026-12-18T08:30:00.000Z",
    timezone: "Asia/Kolkata",
  },
];

/** The KPI card with this label (label and number are siblings in one box). */
function kpi(label: string) {
  const card = screen.getByText(label).parentElement;
  if (!card) throw new Error(`No KPI card for ${label}`);
  return card;
}

// No retries: a failing request shows its error at once instead of after the back-off.
function renderHome() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <SpeakerHome />
    </QueryClientProvider>,
  );
}

const serverError = () => new ApiError(500, "SERVER_ERROR", "Server error");

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: [...REAL_TIMERS] });
  jest.clearAllMocks();
  api.getKpis.mockResolvedValue(kpis);
  api.getRegistrationsChart.mockResolvedValue(chart);
  api.getTodos.mockResolvedValue(todos);
  sessionsApi.listMine.mockResolvedValue({ items: sessions, meta });
});
afterEach(() => jest.useRealTimers());

describe("SpeakerHome on live data", () => {
  it("sends its four requests at once, each block showing its skeleton until its own answer", () => {
    // Nothing answers: all four must already be sent, not one after the other.
    api.getKpis.mockReturnValue(new Promise(() => undefined));
    api.getRegistrationsChart.mockReturnValue(new Promise(() => undefined));
    api.getTodos.mockReturnValue(new Promise(() => undefined));
    sessionsApi.listMine.mockReturnValue(new Promise(() => undefined));

    renderHome();

    expect(api.getKpis).toHaveBeenCalledTimes(1);
    expect(api.getRegistrationsChart).toHaveBeenCalledTimes(1);
    expect(api.getTodos).toHaveBeenCalledTimes(1);
    // The banner and "Your upcoming sessions" share ONE request.
    expect(sessionsApi.listMine).toHaveBeenCalledTimes(1);
    for (const name of [
      "Loading your next session",
      "Loading your numbers",
      "Loading registrations",
      "Loading your sessions",
      "Loading your to-dos",
    ]) {
      expect(screen.getByRole("status", { name })).toBeInTheDocument();
    }
  });

  it("asks for the speaker's next five scheduled sessions, soonest first, and sends no id", async () => {
    renderHome();

    await screen.findByText(/Your next session is/);
    expect(sessionsApi.listMine).toHaveBeenCalledWith({
      status: "scheduled",
      sort: "date",
      pageSize: 5,
    });
  });

  it("greets the speaker and counts down to the next session, in the session's own time zone", async () => {
    renderHome();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Welcome back, Ananya",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Monday, 14 December 2026")).toBeInTheDocument();
    expect(
      screen.getByText(/Fri 18 Dec 2026, 10:00 IST · Hall B/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("timer", {
        name: "3 days, 18 hours, 30 minutes until your next session",
      }),
    ).toBeInTheDocument();
    // The seats meter in the banner (the sessions list repeats the number further down).
    const banner = screen.getByRole("region", { name: "Welcome back, Ananya" });
    expect(within(banner).getByText("248 / 300")).toBeInTheDocument();
    expect(
      within(banner).getByRole("link", { name: "View session" }),
    ).toHaveAttribute("href", `/speaker/sessions/${NEXT_ID}`);
    expect(
      within(banner).getByRole("link", { name: "Prepare polls" }),
    ).toHaveAttribute("href", `/speaker/sessions/${NEXT_ID}?tab=polls`);
  });

  it("says a session that has started is happening now, with no countdown", async () => {
    sessionsApi.listMine.mockResolvedValue({
      items: [
        {
          ...baseSession,
          startAt: "2026-12-14T09:00:00.000Z",
          endAt: "2026-12-14T11:00:00.000Z",
        },
      ],
      meta,
    });

    renderHome();

    expect(await screen.findByText(/Happening now:/)).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.getByText("Live now")).toBeInTheDocument();
  });

  it("shows the four numbers with their notes; the rating is marked Static", async () => {
    renderHome();

    expect(await screen.findByText("642")).toBeInTheDocument();
    expect(kpi("Upcoming sessions")).toHaveTextContent("3");
    expect(kpi("Upcoming sessions")).toHaveTextContent("1 not scheduled yet");
    expect(kpi("Total registrations")).toHaveTextContent("642");
    expect(kpi("Total registrations")).toHaveTextContent("▲ 58 this week");
    expect(kpi("Average rating")).toHaveTextContent("–");
    expect(kpi("Average rating")).toHaveTextContent("Static");
    // The count of open to-dos comes from the to-do list's own request.
    expect(await screen.findByText("Needs your attention")).toBeInTheDocument();
    expect(kpi("Open to-dos")).toHaveTextContent("2");
  });

  it("shows no to-do count (a dash) until the list arrives, and when it fails, without hiding the other cards", async () => {
    api.getTodos.mockRejectedValue(serverError());

    renderHome();

    expect(await screen.findByText("642")).toBeInTheDocument();
    expect(kpi("Open to-dos")).toHaveTextContent("–");
    expect(kpi("Open to-dos")).toHaveTextContent("Not available right now");
  });

  it("summarises the running total and gives the chart a text alternative", async () => {
    renderHome();

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Registrations across your sessions",
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText("+30")).toBeInTheDocument();
    expect(
      screen.getByText("Registered now").previousElementSibling,
    ).toHaveTextContent("642");
    expect(
      screen.getByText("Avg. per day").previousElementSibling,
    ).toHaveTextContent("15");
    expect(
      screen.getByRole("img", {
        name: "Registrations grew from 612 on 12 Dec to 642 on 14 Dec",
      }),
    ).toBeInTheDocument();
  });

  it("has the exact numbers in a table hidden by a wrapping div, not by the table itself", async () => {
    renderHome();

    const table = await screen.findByRole("table", {
      name: "Registrations across your sessions, by day",
    });

    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(table.parentElement).toHaveClass("sr-only");
    expect(table).not.toHaveClass("sr-only");
  });

  it("lists the upcoming sessions with their seats, an almost-full note and an online session without a bar", async () => {
    renderHome();

    const link = await screen.findAllByRole("link", {
      name: "Scaling Next.js Applications",
    });
    expect(link[0]).toHaveAttribute("href", `/speaker/sessions/${NEXT_ID}`);
    expect(
      screen.getByRole("link", { name: "Hands-on: Type-safe APIs" }),
    ).toHaveAttribute("href", `/speaker/sessions/${WORKSHOP_ID}`);
    expect(
      screen.getByText(
        "10:00 – 10:45 · Hall B · Talk · Product Engineering Summit 2026",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("38 / 40 · almost full")).toBeInTheDocument();
    // An online session has no hall, so no seat limit: the count in words.
    expect(screen.getByText("12 registered")).toBeInTheDocument();
    expect(
      screen.getByText(
        "11:30 – 12:30 · Online · Talk · Product Engineering Summit 2026",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute(
      "href",
      "/speaker/sessions",
    );
  });

  it("lists the open to-dos with a link each, from real data", async () => {
    renderHome();

    expect(
      await screen.findByText("Complete your speaker profile"),
    ).toBeInTheDocument();
    expect(screen.getByText("2 open")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open profile" })).toHaveAttribute(
      "href",
      "/speaker/profile",
    );
    expect(screen.getByText("Prepare a poll")).toBeInTheDocument();
    expect(
      screen.getByText("Session starts Fri 18 Dec 2026, 14:00 IST"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add poll" })).toHaveAttribute(
      "href",
      `/speaker/sessions/${WORKSHOP_ID}?tab=polls`,
    );
  });

  it("has no feedback or recent-updates card; only the average rating is still Static", async () => {
    renderHome();

    await screen.findByText("642");
    expect(screen.queryByText("Attendee feedback")).not.toBeInTheDocument();
    expect(screen.queryByText("Recent updates")).not.toBeInTheDocument();
    expect(screen.getAllByText("Static")).toHaveLength(1);
  });
});

describe("SpeakerHome with nothing yet", () => {
  beforeEach(() => {
    api.getKpis.mockResolvedValue({
      upcomingSessions: 0,
      draftSessions: 0,
      registrations: 0,
      registrationsThisWeek: 0,
    });
    api.getRegistrationsChart.mockResolvedValue({
      days: chart.days.map((day) => ({ ...day, total: 0 })),
    });
    api.getTodos.mockResolvedValue([]);
    sessionsApi.listMine.mockResolvedValue({
      items: [],
      meta: { ...meta, total: 0, counts: { ...meta.counts, scheduled: 0 } },
    });
  });

  it("greets without a session, and every list says it is empty", async () => {
    renderHome();

    expect(
      await screen.findByText("You have no upcoming sessions."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.getByText("No upcoming sessions.")).toBeInTheDocument();
    expect(
      await screen.findByText("No registrations yet."),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Nothing to do right now."),
    ).toBeInTheDocument();
  });

  it("shows zeros, 'All done' for to-dos, and no '▲' on a week with no bookings", async () => {
    renderHome();

    expect(await screen.findByText("All done")).toBeInTheDocument();
    expect(kpi("Upcoming sessions")).toHaveTextContent("0");
    expect(kpi("Total registrations")).toHaveTextContent("▲ 0 this week");
    expect(kpi("Open to-dos")).toHaveTextContent("0");
  });
});

describe("SpeakerHome when a request fails", () => {
  it("one block failing does not hide the others, and Try again reloads only that block", async () => {
    api.getRegistrationsChart.mockRejectedValueOnce(serverError());

    renderHome();

    expect(
      await screen.findByText(/We couldn't load the registrations/),
    ).toBeInTheDocument();
    // Everything else loaded.
    expect(await screen.findByText("642")).toBeInTheDocument();
    expect(await screen.findByText(/Your next session is/)).toBeInTheDocument();
    expect(
      await screen.findByText("Complete your speaker profile"),
    ).toBeInTheDocument();

    await userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("+30")).toBeInTheDocument();
    expect(api.getRegistrationsChart).toHaveBeenCalledTimes(2);
    // Only that block asked again.
    expect(api.getKpis).toHaveBeenCalledTimes(1);
    expect(api.getTodos).toHaveBeenCalledTimes(1);
    expect(sessionsApi.listMine).toHaveBeenCalledTimes(1);
  });

  it("a failed KPI request shows an error with Try again instead of the cards", async () => {
    api.getKpis.mockRejectedValueOnce(serverError());

    renderHome();

    expect(
      await screen.findByText(/We couldn't load your numbers/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Upcoming sessions")).not.toBeInTheDocument();
  });

  it("a failed to-do request shows its error with Try again", async () => {
    api.getTodos.mockRejectedValueOnce(serverError());

    renderHome();

    expect(
      await screen.findByText(/We couldn't load your to-dos/),
    ).toBeInTheDocument();
  });
});
