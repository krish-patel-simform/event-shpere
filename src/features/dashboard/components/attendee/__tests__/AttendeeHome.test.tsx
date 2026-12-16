/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../../core/api-client/base-api.service";
import { agendaApiService } from "../../../../agenda/api/agenda-api.service";
import type { AgendaItemDto } from "../../../../agenda";
import type { MyTicketDto } from "../../../../registrations";
import { registrationApiService } from "../../../../registrations/api/registration-api.service";
import { attendeeDashboardApiService } from "../../../api/attendee-dashboard-api.service";
import type { AttendeeKpisDto } from "../../../schemas/attendee-dashboard.schemas";
import { AttendeeHome } from "../AttendeeHome";

// The signed-in user was loaded by the dashboard shell; here only the first name matters.
jest.mock("@/src/features/auth", () => ({
  ...jest.requireActual("@/src/features/auth"),
  useMe: () => ({ data: { firstName: "Ananya" } }),
}));

jest.mock("../../../api/attendee-dashboard-api.service", () => ({
  attendeeDashboardApiService: { getKpis: jest.fn() },
}));
jest.mock("../../../../registrations/api/registration-api.service", () => ({
  registrationApiService: { listMyTickets: jest.fn() },
}));
jest.mock("../../../../agenda/api/agenda-api.service", () => ({
  agendaApiService: { listAgenda: jest.fn() },
}));
const dashboardApi = jest.mocked(attendeeDashboardApiService);
const ticketsApi = jest.mocked(registrationApiService);
const agendaApi = jest.mocked(agendaApiService);

// "Now" is Fri 4 Dec 2026, 10:00 in India. Only the clock is faked: timers stay real, so React
// Query and the test's own waiting still work.
const NOW = new Date("2026-12-04T04:30:00Z");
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

let counter = 0;
function ticket(
  title: string,
  startAt: string,
  endAt: string,
  over: {
    registration?: Partial<MyTicketDto["registration"]>;
    event?: Partial<MyTicketDto["event"]>;
    bookedSessionCount?: number;
  } = {},
): MyTicketDto {
  counter += 1;
  const id = `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`;
  return {
    registration: {
      id,
      eventId: id,
      status: "registered",
      ticketCode: "ES7K3Q9PX2",
      amount: 0,
      currency: "USD",
      reason: null,
      registeredAt: "2026-11-01T00:00:00.000Z",
      ...over.registration,
    } as MyTicketDto["registration"],
    event: {
      id,
      slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      title,
      status: "published",
      startAt,
      endAt,
      timezone: "Asia/Kolkata",
      registrationClosesAt: null,
      venueName: "Pune Expo Centre",
      venueCity: "Pune",
      ...over.event,
    },
    bookedSessionCount: over.bookedSessionCount ?? 0,
  };
}

const running = () =>
  ticket(
    "Product Engineering Summit",
    "2026-12-03T03:30:00.000Z",
    "2026-12-05T12:30:00.000Z",
    { bookedSessionCount: 3 },
  );
const later = () =>
  ticket(
    "Design Systems Day",
    "2026-12-20T03:30:00.000Z",
    "2026-12-20T12:30:00.000Z",
    { registration: { amount: 150000 }, bookedSessionCount: 1 },
  );
const cancelledByOrganizer = () =>
  ticket(
    "Frontend Meetup",
    "2026-12-21T03:30:00.000Z",
    "2026-12-21T12:30:00.000Z",
    { event: { status: "cancelled" }, registration: { status: "cancelled" } },
  );
const cancelledByUser = () =>
  ticket(
    "Data Conference",
    "2026-12-22T03:30:00.000Z",
    "2026-12-22T12:30:00.000Z",
    { registration: { status: "cancelled" } },
  );

const page = (items: MyTicketDto[]) => ({
  items,
  meta: { page: 1, pageSize: 10, total: items.length },
});

const kpis: AttendeeKpisDto = {
  upcomingEvents: 2,
  sessionsBooked: 4,
  pollsVoted: 7,
};

const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
function session(
  n: number,
  title: string,
  startsAt: string,
  endsAt: string,
  over: Partial<AgendaItemDto> = {},
): AgendaItemDto {
  return {
    id: `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`,
    eventId: EVENT_ID,
    eventSlug: "product-summit",
    eventTitle: "Product Engineering Summit",
    title,
    type: "talk",
    mode: "in_person",
    startsAt,
    endsAt,
    hall: "Hall B",
    speakers: ["Ananya Rao"],
    seat: "booked",
    capacity: 100,
    cancelled: false,
    eventRegistered: true,
    eventEnded: false,
    position: null,
    addedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  };
}
const scaling = session(
  1,
  "Scaling Next.js",
  "2026-12-04T04:30:00.000Z",
  "2026-12-04T05:15:00.000Z",
);
const handsOn = session(
  2,
  "Hands-on APIs",
  "2026-12-04T08:30:00.000Z",
  "2026-12-04T10:30:00.000Z",
  { hall: null, speakers: [], seat: "open" },
);
// Overlaps "Scaling Next.js" and comes after it in the agenda: a backup, so it is not shown.
const backup = session(
  3,
  "Backup talk",
  "2026-12-04T05:00:00.000Z",
  "2026-12-04T06:00:00.000Z",
);
const cancelled = session(
  4,
  "Cancelled talk",
  "2026-12-04T11:00:00.000Z",
  "2026-12-04T12:00:00.000Z",
  { cancelled: true },
);
const tomorrow = session(
  5,
  "Tomorrow talk",
  "2026-12-05T04:30:00.000Z",
  "2026-12-05T05:30:00.000Z",
);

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
      <AttendeeHome />
    </QueryClientProvider>,
  );
}

const serverError = () => new ApiError(500, "SERVER_ERROR", "Server error");

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: [...REAL_TIMERS] });
  jest.clearAllMocks();
  dashboardApi.getKpis.mockResolvedValue(kpis);
  ticketsApi.listMyTickets.mockResolvedValue(
    page([running(), later(), cancelledByOrganizer(), cancelledByUser()]),
  );
  agendaApi.listAgenda.mockResolvedValue([
    scaling,
    backup,
    handsOn,
    cancelled,
    tomorrow,
  ]);
});
afterEach(() => jest.useRealTimers());

describe("AttendeeHome: the banner", () => {
  it("shows the event running now, with its day, and no countdown", async () => {
    renderHome();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Hi Ananya, Product Engineering Summit is on now",
      }),
    ).toBeInTheDocument();
    const banner = screen.getByRole("region", {
      name: "Hi Ananya, Product Engineering Summit is on now",
    });
    expect(within(banner).getByText("Happening now")).toBeInTheDocument();
    expect(
      within(banner).getByText(
        /Day 2 of 3 · Thu 3 – Sat 5 Dec 2026 · Pune Expo Centre, Pune/,
      ),
    ).toBeInTheDocument();
    expect(within(banner).getByText("3 sessions booked")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(
      within(banner).getByRole("link", { name: "View event" }),
    ).toHaveAttribute("href", "/events/product-engineering-summit");
    expect(
      within(banner).getByRole("link", { name: "My schedule" }),
    ).toHaveAttribute("href", "/my-agenda");
  });

  it("shows the next event with a countdown when none is running", async () => {
    ticketsApi.listMyTickets.mockResolvedValue(page([later()]));

    renderHome();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Hi Ananya, Design Systems Day is coming up",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Your next event")).toBeInTheDocument();
    expect(
      screen.getByRole("timer", {
        name: "15 days, 23 hours, 0 minutes until your next event",
      }),
    ).toBeInTheDocument();
  });

  it("skips an event that was cancelled, and a ticket the user cancelled, to find the next event", async () => {
    ticketsApi.listMyTickets.mockResolvedValue(
      page([cancelledByOrganizer(), cancelledByUser(), later()]),
    );

    renderHome();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Hi Ananya, Design Systems Day is coming up",
      }),
    ).toBeInTheDocument();
  });

  it("greets and points to browsing when there is no event", async () => {
    ticketsApi.listMyTickets.mockResolvedValue(page([]));

    renderHome();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Hi Ananya, find your next event",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("You have no upcoming events yet."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });
});

describe("AttendeeHome: requests", () => {
  it("sends its four requests at once, each block showing its skeleton until its own answer", () => {
    // Nothing answers: all of them must already be sent, not one after the other.
    dashboardApi.getKpis.mockReturnValue(new Promise(() => undefined));
    ticketsApi.listMyTickets.mockReturnValue(new Promise(() => undefined));
    agendaApi.listAgenda.mockReturnValue(new Promise(() => undefined));

    renderHome();

    expect(dashboardApi.getKpis).toHaveBeenCalledTimes(1);
    // The banner and "My events" share ONE request.
    expect(ticketsApi.listMyTickets).toHaveBeenCalledTimes(1);
    expect(agendaApi.listAgenda).toHaveBeenCalledTimes(1);
    for (const name of [
      "Loading your next event",
      "Loading your numbers",
      "Loading your events",
      "Loading your schedule",
    ]) {
      expect(screen.getByRole("status", { name })).toBeInTheDocument();
    }
  });

  it("asks for the upcoming tickets of every status, ten at most, and sends no id", async () => {
    renderHome();

    await screen.findByText("Event cancelled");
    expect(ticketsApi.listMyTickets).toHaveBeenCalledWith({
      when: "upcoming",
      status: "all",
      pageSize: 10,
    });
  });
});

describe("AttendeeHome: the numbers", () => {
  it("shows the three cards, and no 'Sessions to rate'", async () => {
    renderHome();

    expect(await screen.findByText("Polls voted")).toBeInTheDocument();
    expect(kpi("Upcoming events")).toHaveTextContent("2");
    expect(kpi("Sessions booked")).toHaveTextContent("4");
    expect(kpi("Polls voted")).toHaveTextContent("7");
    expect(screen.queryByText("Sessions to rate")).not.toBeInTheDocument();
  });
});

describe("AttendeeHome: my events", () => {
  it("lists the events that are on, and the one the organizer cancelled; not the one the user cancelled", async () => {
    renderHome();

    expect(
      await screen.findByRole("link", { name: "Design Systems Day" }),
    ).toHaveAttribute("href", "/events/design-systems-day");
    expect(
      screen.getByRole("link", { name: "Product Engineering Summit" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Frontend Meetup")).toBeInTheDocument();
    expect(screen.getByText("Event cancelled")).toBeInTheDocument();
    expect(screen.queryByText("Data Conference")).not.toBeInTheDocument();
  });

  it("shows the price, the city and the booked sessions of each, and marks the running one", async () => {
    renderHome();

    expect(await screen.findByText(/\$1,500/)).toHaveTextContent(
      /Pune · \$1,500 · 1 session booked/,
    );
    expect(screen.getByText(/Free · 3 sessions booked/)).toBeInTheDocument();
    // "Happening now" is on the running event's row (and in the banner).
    expect(screen.getAllByText("Happening now")).toHaveLength(2);
    expect(screen.getAllByText("Registered")).toHaveLength(1);
  });

  it("lists at most 5 events", async () => {
    ticketsApi.listMyTickets.mockResolvedValue(
      page(
        Array.from({ length: 8 }, (_, index) =>
          ticket(
            `Event number ${index + 1}`,
            `2026-12-${String(10 + index).padStart(2, "0")}T03:30:00.000Z`,
            `2026-12-${String(10 + index).padStart(2, "0")}T12:30:00.000Z`,
          ),
        ),
      ),
    );

    renderHome();

    await screen.findByRole("link", { name: "Event number 1" });
    expect(
      screen.getByRole("link", { name: "Event number 5" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Event number 6" })).toBeNull();
  });

  it("says there are none, with a way to browse", async () => {
    ticketsApi.listMyTickets.mockResolvedValue(page([]));

    renderHome();

    expect(
      await screen.findByText("No upcoming events. Browse events to register."),
    ).toBeInTheDocument();
  });
});

describe("AttendeeHome: today's schedule", () => {
  it("lists today's sessions in time order, with the IST time, hall, speaker, event and seat", async () => {
    renderHome();

    // The card's "Today" line shows while it loads, so wait for a session, not for the line.
    expect(
      await screen.findByRole("link", { name: "Scaling Next.js" }),
    ).toHaveAttribute("href", `/events/product-summit/sessions/${scaling.id}`);
    expect(screen.getByText("Today · Fri 4 Dec")).toBeInTheDocument();
    expect(screen.getByText("10:00–10:45")).toBeInTheDocument();
    expect(
      screen.getByText("Hall B · Ananya Rao · Product Engineering Summit"),
    ).toBeInTheDocument();
    expect(screen.getByText("Booked")).toBeInTheDocument();
    // No hall: online. A session that still needs a seat says so.
    expect(screen.getByText("14:00–16:00")).toBeInTheDocument();
    expect(
      screen.getByText("Online · Product Engineering Summit"),
    ).toBeInTheDocument();
    expect(screen.getByText("Seat needed")).toBeInTheDocument();
  });

  it("leaves out a backup of a clash, a cancelled session and another day's session", async () => {
    renderHome();

    await screen.findByRole("link", { name: "Scaling Next.js" });
    expect(screen.queryByText("Backup talk")).not.toBeInTheDocument();
    expect(screen.queryByText("Cancelled talk")).not.toBeInTheDocument();
    expect(screen.queryByText("Tomorrow talk")).not.toBeInTheDocument();
  });

  it("marks a session that is already over with a filled dot", async () => {
    // 08:30–09:15 IST is over at 10:00 IST; the 10:00 session is running and the 14:00 one is
    // still to come.
    const morning = session(
      6,
      "Morning keynote",
      "2026-12-04T03:00:00.000Z",
      "2026-12-04T03:45:00.000Z",
    );
    agendaApi.listAgenda.mockResolvedValue([morning, scaling, handsOn]);

    renderHome();

    await screen.findByRole("link", { name: "Morning keynote" });
    const dots = document.querySelectorAll("ol li > span[aria-hidden='true']");
    expect(dots).toHaveLength(3);
    expect(dots[0]).toHaveClass("bg-brand");
    expect(dots[1]).toHaveClass("bg-surface");
    expect(dots[2]).toHaveClass("bg-surface");
  });

  it("says nothing is planned today, with a link to plan the agenda", async () => {
    agendaApi.listAgenda.mockResolvedValue([tomorrow]);

    renderHome();

    expect(
      await screen.findByText("Nothing planned for today."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Plan your agenda" }),
    ).toHaveAttribute("href", "/my-agenda/build");
    expect(screen.getByRole("link", { name: "Full schedule" })).toHaveAttribute(
      "href",
      "/my-agenda",
    );
  });
});

describe("AttendeeHome: what was taken away, and what stays", () => {
  it("has no 'Rate your session' card and no 'Become an organizer' card", async () => {
    renderHome();

    await screen.findByText("Polls voted");
    expect(screen.queryByText("Rate your session")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Want to run your own events?"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Become an organizer" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the notifications card, empty and marked Static", async () => {
    renderHome();

    expect(
      await screen.findByRole("heading", { name: "Notifications" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No notifications yet.")).toBeInTheDocument();
    expect(screen.getAllByText("Static")).toHaveLength(1);
  });
});

describe("AttendeeHome: when a request fails", () => {
  it("one block failing does not hide the others, and Try again reloads only that block", async () => {
    agendaApi.listAgenda.mockRejectedValueOnce(serverError());

    renderHome();

    expect(
      await screen.findByText(/We couldn't load your schedule/),
    ).toBeInTheDocument();
    // Everything else loaded.
    expect(await screen.findByText("Polls voted")).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "Design Systems Day" }),
    ).toBeInTheDocument();

    await userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("link", { name: "Scaling Next.js" }),
    ).toBeInTheDocument();
    expect(agendaApi.listAgenda).toHaveBeenCalledTimes(2);
    // Only that block asked again.
    expect(dashboardApi.getKpis).toHaveBeenCalledTimes(1);
    expect(ticketsApi.listMyTickets).toHaveBeenCalledTimes(1);
  });

  it("a failed tickets request shows its error in the banner and in My events", async () => {
    ticketsApi.listMyTickets.mockRejectedValueOnce(serverError());

    renderHome();

    expect(
      await screen.findAllByText(/We couldn't load your events/),
    ).toHaveLength(2);
    // The rest of the page is not affected.
    expect(await screen.findByText("Polls voted")).toBeInTheDocument();
  });

  it("a failed KPI request shows an error with Try again instead of the cards", async () => {
    dashboardApi.getKpis.mockRejectedValueOnce(serverError());

    renderHome();

    expect(
      await screen.findByText(/We couldn't load your numbers/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Upcoming events")).not.toBeInTheDocument();
  });
});
