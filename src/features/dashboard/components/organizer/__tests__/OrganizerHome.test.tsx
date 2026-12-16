/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../../core/api-client/base-api.service";
import { organizerDashboardApiService } from "../../../api/organizer-dashboard-api.service";
import type { PublishReadinessDto } from "../../../../events";
import type {
  OrganizerKpisDto,
  OrganizerRegistrationsChartDto,
  OrganizerTopEventDto,
} from "../../../schemas/organizer-dashboard.schemas";
import { OrganizerHome } from "../OrganizerHome";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));

jest.mock("../../../api/organizer-dashboard-api.service", () => ({
  organizerDashboardApiService: {
    getKpis: jest.fn(),
    getRegistrationsChart: jest.fn(),
    getPublishReadiness: jest.fn(),
    getTopEvents: jest.fn(),
    getTicketSales: jest.fn(),
    getAttendance: jest.fn(),
    getPollParticipation: jest.fn(),
  },
}));
const api = jest.mocked(organizerDashboardApiService);

const kpis: OrganizerKpisDto = {
  publishedEvents: 2,
  draftEvents: 1,
  completedEvents: 1,
  registrations: 1284,
  registrationsThisWeek: 96,
  seatsFilledPct: 68,
};

const chart: OrganizerRegistrationsChartDto = {
  days: [
    { date: "2026-10-18", count: 146 },
    { date: "2026-10-19", count: 162 },
    { date: "2026-10-20", count: 118 },
  ],
  changePct: 18,
};

const DRAFT_ID = "c1d2e3f4-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const readiness: PublishReadinessDto = {
  event: {
    id: DRAFT_ID,
    slug: "data-engineering-conference-2027",
    title: "Data Engineering Conference 2027",
    startAt: "2027-01-09T03:30:00.000Z",
    timezone: "Asia/Kolkata",
  },
  items: [
    {
      key: "details",
      title: "Event details",
      ok: true,
      description: "Dates, venue, capacity and ticket price are set.",
      action: null,
    },
    {
      key: "content",
      title: "Page content",
      ok: false,
      description: "The description is missing.",
      action: {
        label: "Write content",
        href: `/organizer/events/${DRAFT_ID}/edit?step=content`,
      },
    },
    {
      key: "halls",
      title: "Halls",
      ok: true,
      description: "4 halls available at the venue.",
      action: null,
    },
    {
      key: "sessions",
      title: "Sessions on the schedule",
      ok: false,
      description: "2 sessions are not scheduled yet.",
      action: {
        label: "Review sessions",
        href: `/organizer/events/${DRAFT_ID}/sessions`,
      },
    },
  ],
  summary: "Missing: content, 2 unscheduled sessions",
  canPublish: false,
};

const baseEvent: OrganizerTopEventDto = {
  id: "b8e2d4f6-9c31-4a7b-8e50-1d3f5a7c9b01",
  slug: "product-engineering-summit-2026",
  title: "Product Engineering Summit 2026",
  status: "published",
  startAt: "2026-12-03T03:30:00.000Z",
  endAt: "2026-12-05T12:30:00.000Z",
  timezone: "Asia/Kolkata",
  city: "Pune",
  ticketPrice: 0,
  currency: "USD",
  capacity: 300,
  registered: 180,
  sessionCount: 18,
};
const events: OrganizerTopEventDto[] = [
  baseEvent,
  {
    ...baseEvent,
    id: "b8e2d4f6-9c31-4a7b-8e50-1d3f5a7c9b02",
    title: "Design Systems Engineering Day",
    startAt: "2026-11-14T04:00:00.000Z",
    endAt: "2026-11-14T12:00:00.000Z",
    ticketPrice: 150000,
    capacity: 150,
    registered: 138,
    sessionCount: 9,
  },
  {
    ...baseEvent,
    id: "b8e2d4f6-9c31-4a7b-8e50-1d3f5a7c9b03",
    title: "Frontend Day 2025",
    status: "completed",
    startAt: "2025-06-14T03:30:00.000Z",
    endAt: "2025-06-14T12:30:00.000Z",
    registered: 412,
    sessionCount: 16,
  },
  {
    ...baseEvent,
    id: "b8e2d4f6-9c31-4a7b-8e50-1d3f5a7c9b04",
    title: "Data Engineering Conference 2027",
    status: "draft",
    startAt: "2027-01-09T03:30:00.000Z",
    endAt: "2027-01-10T12:30:00.000Z",
    city: null,
    ticketPrice: 250000,
    capacity: null,
    registered: 0,
    sessionCount: 12,
  },
  {
    ...baseEvent,
    id: "b8e2d4f6-9c31-4a7b-8e50-1d3f5a7c9b05",
    title: "Frontend Meetup: November Edition",
    status: "cancelled",
    registered: 0,
    sessionCount: 4,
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
      <OrganizerHome />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  api.getKpis.mockResolvedValue(kpis);
  api.getRegistrationsChart.mockResolvedValue(chart);
  api.getPublishReadiness.mockResolvedValue(readiness);
  api.getTopEvents.mockResolvedValue(events);
  // The analytics section has its own tests (OrganizerAnalytics.test.tsx): here it only has to
  // answer, with nothing in it.
  api.getTicketSales.mockResolvedValue({
    from: "2026-11-15",
    to: "2026-12-14",
    days: [],
    totalCents: 0,
    totalTickets: 0,
  });
  api.getAttendance.mockResolvedValue({
    from: "2026-11-15",
    to: "2026-12-14",
    events: [],
  });
  api.getPollParticipation.mockResolvedValue({
    from: "2026-11-15",
    to: "2026-12-14",
    slices: [],
    totalParticipations: 0,
  });
});

describe("OrganizerHome", () => {
  it("has the heading and a create-event link to the organizer's new-event form", () => {
    renderHome();

    expect(
      screen.getByRole("heading", { level: 1, name: "Organizer dashboard" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create event" })).toHaveAttribute(
      "href",
      "/organizer/events/new",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("sends its four requests at once, each block showing its skeleton until its own answer", () => {
    // Nothing answers: all four must already be sent, not one after the other.
    api.getKpis.mockReturnValue(new Promise(() => undefined));
    api.getRegistrationsChart.mockReturnValue(new Promise(() => undefined));
    api.getPublishReadiness.mockReturnValue(new Promise(() => undefined));
    api.getTopEvents.mockReturnValue(new Promise(() => undefined));

    renderHome();

    expect(api.getKpis).toHaveBeenCalledTimes(1);
    expect(api.getRegistrationsChart).toHaveBeenCalledTimes(1);
    expect(api.getPublishReadiness).toHaveBeenCalledTimes(1);
    expect(api.getTopEvents).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("status", { name: "Loading the publish checklist" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading your numbers" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading registrations" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading your events" }),
    ).toBeInTheDocument();
  });

  it("shows the three numbers with their notes, and no rating card", async () => {
    renderHome();

    expect(await screen.findByText("1,284")).toBeInTheDocument();
    expect(kpi("Published events")).toHaveTextContent("2");
    expect(kpi("Published events")).toHaveTextContent("1 draft · 1 completed");
    expect(kpi("Event registrations")).toHaveTextContent("▲ 96 this week");
    expect(kpi("Seats filled")).toHaveTextContent("68%");
    expect(screen.queryByText("Avg. session rating")).not.toBeInTheDocument();
  });

  it("draws the registrations chart after its skeleton, with a text alternative and the change", async () => {
    renderHome();

    expect(
      screen.getByRole("heading", { level: 2, name: "Registrations per day" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("▲ 18% vs previous 3 days"),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("img", {
        name: "Daily registrations from 18 Oct to 20 Oct, ranging from 118 to 162 per day, peaking on 19 Oct.",
      }),
    ).toBeInTheDocument();
  });

  it("has the exact numbers in a table hidden by a wrapping div, not by the table itself", async () => {
    renderHome();

    const table = await screen.findByRole("table", {
      name: "Registrations per day",
    });
    expect(table).not.toHaveClass("sr-only");
    expect(table.parentElement).toHaveClass("sr-only");
    expect(screen.getByRole("row", { name: /19 Oct/ })).toHaveTextContent(
      "162",
    );
  });

  it("lists the top events with status, seats, price and a link to each event's own page", async () => {
    renderHome();

    const table = await screen.findByRole("table", { name: "Your events" });
    expect(within(table).getAllByRole("row")).toHaveLength(6);
    // The dates are written in the event's own time zone; 0 cents reads "Free".
    expect(
      within(table).getAllByText("3 – 5 Dec 2026 · Pune · Free").length,
    ).toBeGreaterThan(0);
    expect(
      within(table).getByText("14 Nov 2026 · Pune · $1,500"),
    ).toBeInTheDocument();
    expect(within(table).getByText("180 / 300")).toBeInTheDocument();
    expect(within(table).getByText("138 / 150")).toBeInTheDocument();
    for (const status of ["Published", "Draft", "Cancelled", "Completed"]) {
      expect(within(table).getAllByText(status).length).toBeGreaterThan(0);
    }
    expect(
      screen.getByRole("link", {
        name: "Manage Product Engineering Summit 2026",
      }),
    ).toHaveAttribute("href", `/organizer/events/${events[0].id}`);
    expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute(
      "href",
      "/organizer/events",
    );
  });

  it("says what each kind of event shows in its registrations column", async () => {
    renderHome();

    const table = await screen.findByRole("table", { name: "Your events" });
    // Over: the count in words. Draft: not open. Cancelled: no seats to show.
    expect(within(table).getByText("412 registered")).toBeInTheDocument();
    expect(within(table).getByText("Not open yet")).toBeInTheDocument();
    expect(within(table).getAllByText("Cancelled").length).toBeGreaterThan(0);
    // A draft with no venue says so.
    expect(
      within(table).getByText(/No venue yet · \$2,500/),
    ).toBeInTheDocument();
  });

  it("shows the real checklist of the draft closest to launch, and what is missing", async () => {
    renderHome();

    expect(await screen.findByText("2 / 4")).toBeInTheDocument();
    const card = screen.getByRole("region", { name: "Ready to publish?" });
    expect(card).toHaveTextContent("Data Engineering Conference 2027");
    // Not live sample data any more: no Static badge.
    expect(within(card).queryByText("Static")).not.toBeInTheDocument();
    // A done item is just its title; one that is not done says what is missing.
    expect(within(card).getByText("Event details")).toBeInTheDocument();
    expect(
      within(card).queryByText(
        "Dates, venue, capacity and ticket price are set.",
      ),
    ).not.toBeInTheDocument();
    expect(
      within(card).getByText("The description is missing."),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("2 sessions are not scheduled yet."),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("link", { name: "Write content" }),
    ).toHaveAttribute(
      "href",
      `/organizer/events/${DRAFT_ID}/edit?step=content`,
    );
    expect(
      within(card).getByRole("link", { name: "Review sessions" }),
    ).toHaveAttribute("href", `/organizer/events/${DRAFT_ID}/sessions`);
  });

  it("cannot publish while something is missing: a disabled button and the summary", async () => {
    renderHome();

    expect(
      await screen.findByText("Missing: content, 2 unscheduled sessions"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Publish event" }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("link", { name: "Review and publish" }),
    ).not.toBeInTheDocument();
  });

  it("when every item is done, the button leads to the event page where it is published", async () => {
    api.getPublishReadiness.mockResolvedValue({
      ...readiness,
      items: readiness.items.map((item) => ({
        ...item,
        ok: true,
        action: null,
      })),
      summary: null,
      canPublish: true,
    });

    renderHome();

    expect(
      await screen.findByRole("link", { name: "Review and publish" }),
    ).toHaveAttribute("href", `/organizer/events/${DRAFT_ID}`);
    expect(screen.getByText("4 / 4")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Publish event" }),
    ).not.toBeInTheDocument();
  });

  it("says so when no draft is waiting to be published", async () => {
    api.getPublishReadiness.mockResolvedValue(null);

    renderHome();

    expect(
      await screen.findByText("No drafts waiting to be published."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Publish event" }),
    ).not.toBeInTheDocument();
  });

  it("the checklist failing does not hide the other blocks, and Try again reloads only it", async () => {
    api.getPublishReadiness.mockRejectedValueOnce(
      new ApiError(500, "SERVER_ERROR", "Server error"),
    );

    renderHome();

    expect(
      await screen.findByText(/We couldn't load the checklist/),
    ).toBeInTheDocument();
    expect(await screen.findByText("1,284")).toBeInTheDocument();

    api.getPublishReadiness.mockResolvedValue(readiness);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("2 / 4")).toBeInTheDocument();
    expect(api.getKpis).toHaveBeenCalledTimes(1);
    expect(api.getTopEvents).toHaveBeenCalledTimes(1);
  });

  it("no longer has a Needs attention block", async () => {
    renderHome();
    await screen.findByText("1,284");

    expect(
      screen.queryByRole("heading", { name: "Needs attention" }),
    ).not.toBeInTheDocument();
  });

  it("each block says what is missing when the organizer has nothing yet", async () => {
    api.getKpis.mockResolvedValue({
      publishedEvents: 0,
      draftEvents: 0,
      completedEvents: 0,
      registrations: 0,
      registrationsThisWeek: 0,
      seatsFilledPct: null,
    });
    api.getRegistrationsChart.mockResolvedValue({
      days: [{ date: "2026-10-20", count: 0 }],
      changePct: null,
    });
    api.getTopEvents.mockResolvedValue([]);

    renderHome();

    expect(
      await screen.findByText("No registrations in this period."),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No events yet. Create your first event."),
    ).toBeInTheDocument();
    // No seat limit anywhere: a dash, never "0%".
    expect(kpi("Seats filled")).toHaveTextContent("–");
    expect(kpi("Seats filled")).toHaveTextContent(
      "No published event has a seat limit",
    );
    expect(
      screen.getByText("No earlier period to compare"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Your events" })).toBeNull();
  });

  it("one block failing does not hide the others, and Try again reloads only that block", async () => {
    api.getTopEvents.mockRejectedValueOnce(
      new ApiError(500, "SERVER_ERROR", "Server error"),
    );

    renderHome();

    expect(
      await screen.findByText(/We couldn't load your events/),
    ).toBeInTheDocument();
    expect(await screen.findByText("1,284")).toBeInTheDocument();
    expect(
      await screen.findByText("▲ 18% vs previous 3 days"),
    ).toBeInTheDocument();

    api.getTopEvents.mockResolvedValue(events);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("table", { name: "Your events" }),
    ).toBeInTheDocument();
    expect(api.getKpis).toHaveBeenCalledTimes(1);
    expect(api.getRegistrationsChart).toHaveBeenCalledTimes(1);
  });
});
