/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import {
  parseRecentEvents,
  RECENT_EVENTS_KEY,
} from "@/src/core/pwa/recently-viewed";
import { renderWithClient } from "../../__fixtures__/render";
import { eventApiService } from "../../api/event-api.service";
import { EVENT_ROUTES } from "../../routes";
import type { PublicEventDetailDto } from "../../schemas/event-public.schemas";
import { PublicEventDetail } from "../PublicEventDetail";

jest.mock("../../api/event-api.service", () => ({
  eventApiService: { getPublic: jest.fn() },
}));
const api = jest.mocked(eventApiService);

// The registration card has its own tests (registrations feature): here it only has to receive
// the event, so it is a stub that shows what it was given.
jest.mock("@/src/features/registrations", () => ({
  EventRegistrationCard: ({
    event,
    eventTitle,
  }: {
    event: { id: string; status: string };
    eventTitle: string;
  }) => (
    <p>
      Registration card: {event.id} · {event.status} · {eventTitle}
    </p>
  ),
}));

const EVENT_ID = "6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d";

const SESSION_ONE = "3f2b8a10-6c4d-4e57-8b19-0a1d2c3e4f01";
const SESSION_TWO = "3f2b8a10-6c4d-4e57-8b19-0a1d2c3e4f02";
const SESSION_THREE = "3f2b8a10-6c4d-4e57-8b19-0a1d2c3e4f03";

const ananya = {
  slug: "ananya-rao",
  name: "Ananya Rao",
  role: "speaker" as const,
};

const detail = (
  overrides: Partial<PublicEventDetailDto> = {},
): PublicEventDetailDto => ({
  id: EVENT_ID,
  slug: "product-engineering-summit-2026",
  title: "Product Engineering Summit 2026",
  status: "published",
  startAt: "2026-12-03T03:30:00.000Z",
  endAt: "2026-12-05T12:30:00.000Z",
  timezone: "Asia/Kolkata",
  venue: {
    name: "Convention Centre",
    addressLine: "12 MG Road",
    city: "Pune",
    state: "Maharashtra",
    postalCode: "411001",
  },
  ticketPrice: 150000,
  seatsLeft: 120,
  seatsHeld: 0,
  registrationOpensAt: null,
  registrationClosesAt: null,
  content: {
    tagline: "Three days for people who build products",
    about: "First paragraph.\n\nSecond paragraph.",
    venueGuide: "Enter by Gate 2.",
    highlights: [{ title: "Live polls", description: "In every hall" }],
    faqs: [
      { question: "Do I book sessions?", answer: "Yes, after registering." },
    ],
    seo: { metaTitle: null, metaDescription: null },
    coverImage: null,
    gallery: [],
  },
  sessions: [
    {
      id: SESSION_ONE,
      title: "Opening Keynote",
      type: "keynote",
      mode: "in_person",
      startAt: "2026-12-03T04:00:00.000Z",
      endAt: "2026-12-03T05:00:00.000Z",
      hallName: "Main Hall",
      price: 0,
      requiresRegistration: false,
      speakers: [ananya],
    },
    {
      id: SESSION_TWO,
      title: "Hands-on Workshop",
      type: "workshop",
      mode: "in_person",
      startAt: "2026-12-04T08:30:00.000Z",
      endAt: "2026-12-04T10:30:00.000Z",
      hallName: "Lab 3",
      price: 50000,
      requiresRegistration: true,
      speakers: [ananya],
    },
    {
      id: SESSION_THREE,
      title: "Unscheduled idea",
      type: "talk",
      mode: "online",
      startAt: null,
      endAt: null,
      hallName: null,
      price: 0,
      requiresRegistration: false,
      speakers: [],
    },
  ],
  ...overrides,
});

beforeEach(() => {
  jest.resetAllMocks();
  api.getPublic.mockResolvedValue(detail());
});

describe("PublicEventDetail", () => {
  it("asks for the event by its slug and shows a skeleton while it loads", () => {
    api.getPublic.mockReturnValue(new Promise(() => {}));
    renderWithClient(<PublicEventDetail slug="summit" />);

    expect(api.getPublic).toHaveBeenCalledWith("summit");
    expect(
      screen.getByRole("status", { name: "Loading event" }),
    ).toBeInTheDocument();
  });

  it("shows the title, tagline, dates, place and price", async () => {
    renderWithClient(<PublicEventDetail slug="summit" />);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Product Engineering Summit 2026",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Three days for people who build products"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Thu 3 – Sat 5 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByText("Convention Centre, Pune")).toBeInTheDocument();
    const box = within(
      screen.getByRole("complementary", { name: "Registration" }),
    );
    expect(box.getByText("$1,500")).toBeInTheDocument();
    expect(box.getByText("120 seats left")).toBeInTheDocument();
  });

  describe("seats held while their buyer pays", () => {
    const registrationBox = () =>
      within(screen.getByRole("complementary", { name: "Registration" }));

    it("says how many are held, under the seats left", async () => {
      api.getPublic.mockResolvedValue(detail({ seatsLeft: 3, seatsHeld: 2 }));
      renderWithClient(<PublicEventDetail slug="summit" />);
      await screen.findByRole("heading", { level: 1 });

      const box = registrationBox();
      expect(box.getByText("3 seats left")).toBeInTheDocument();
      expect(
        box.getByText(/2 seats are held by people who are paying/),
      ).toBeInTheDocument();
    });

    it("says 'all seats taken or held', not 'sold out', when the rest are only held", async () => {
      api.getPublic.mockResolvedValue(detail({ seatsLeft: 0, seatsHeld: 1 }));
      renderWithClient(<PublicEventDetail slug="summit" />);
      await screen.findByRole("heading", { level: 1 });

      const box = registrationBox();
      expect(box.getByText("All seats taken or held")).toBeInTheDocument();
      expect(box.queryByText("Sold out")).not.toBeInTheDocument();
      expect(
        box.getByText(/1 seat is held by people who are paying/),
      ).toBeInTheDocument();
    });

    it("says sold out, with no held line, when every seat is really taken", async () => {
      api.getPublic.mockResolvedValue(detail({ seatsLeft: 0, seatsHeld: 0 }));
      renderWithClient(<PublicEventDetail slug="summit" />);
      await screen.findByRole("heading", { level: 1 });

      const box = registrationBox();
      expect(box.getByText("Sold out")).toBeInTheDocument();
      expect(
        box.queryByText(/held by people who are paying/),
      ).not.toBeInTheDocument();
    });

    it("shows no held line when nothing is held", async () => {
      renderWithClient(<PublicEventDetail slug="summit" />);
      await screen.findByRole("heading", { level: 1 });

      expect(
        registrationBox().queryByText(/held by people who are paying/),
      ).not.toBeInTheDocument();
    });
  });

  it("links back to the events list", async () => {
    renderWithClient(<PublicEventDetail slug="summit" />);

    expect(await screen.findByRole("link", { name: "Events" })).toHaveAttribute(
      "href",
      EVENT_ROUTES.browse,
    );
  });

  it("writes the description as paragraphs, with highlights and FAQ", async () => {
    renderWithClient(<PublicEventDetail slug="summit" />);

    expect(await screen.findByText("First paragraph.")).toBeInTheDocument();
    expect(screen.getByText("Second paragraph.")).toBeInTheDocument();
    expect(screen.getByText("Live polls")).toBeInTheDocument();
    expect(screen.getByText("Do I book sessions?")).toBeInTheDocument();
    expect(screen.getByText("Enter by Gate 2.")).toBeInTheDocument();
  });

  it("has a link to each section that has content", async () => {
    renderWithClient(<PublicEventDetail slug="summit" />);
    await screen.findByRole("heading", { level: 1 });

    const nav = within(
      screen.getByRole("navigation", { name: "Event sections" }),
    );
    expect(nav.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "About",
      "Schedule",
      "Speakers",
      "Venue",
      "FAQ",
    ]);
  });

  it("puts the registration card in the price box, with the event's id and title", async () => {
    renderWithClient(<PublicEventDetail slug="summit" />);
    await screen.findByRole("heading", { level: 1 });

    const box = within(
      screen.getByRole("complementary", { name: "Registration" }),
    );
    expect(
      box.getByText(
        `Registration card: ${EVENT_ID} · published · Product Engineering Summit 2026`,
      ),
    ).toBeInTheDocument();
    // Nothing on the page is static any more except the organiser's name.
    expect(box.queryByText("Static")).not.toBeInTheDocument();
  });

  it("shows a cancelled event with a banner, no seats, and tells the card", async () => {
    api.getPublic.mockResolvedValue(detail({ status: "cancelled" }));
    renderWithClient(<PublicEventDetail slug="summit" />);

    expect(
      await screen.findByText("This event was cancelled", {
        selector: "p, div, strong, span",
      }),
    ).toBeInTheDocument();
    const box = within(
      screen.getByRole("complementary", { name: "Registration" }),
    );
    expect(box.queryByText("120 seats left")).not.toBeInTheDocument();
    expect(box.getByText(/· cancelled ·/)).toBeInTheDocument();
  });

  it("still shows the facts when the CMS did not answer", async () => {
    api.getPublic.mockResolvedValue(detail({ content: null }));
    renderWithClient(<PublicEventDetail slug="summit" />);

    expect(
      await screen.findByText("More details are coming"),
    ).toBeInTheDocument();
    expect(screen.getByText("Convention Centre, Pune")).toBeInTheDocument();
    expect(screen.getByText("$1,500")).toBeInTheDocument();
  });

  it("shows no venue or schedule section for an event without them", async () => {
    api.getPublic.mockResolvedValue(
      detail({ venue: null, sessions: [], content: null }),
    );
    renderWithClient(<PublicEventDetail slug="summit" />);
    await screen.findByRole("heading", { level: 1 });

    expect(screen.getByText("Venue to be announced")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Schedule" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Venue" }),
    ).not.toBeInTheDocument();
  });
});

describe("the schedule and speakers", () => {
  it("shows one day at a time, each session with time, hall and speaker", async () => {
    const user = userEvent.setup();
    renderWithClient(<PublicEventDetail slug="summit" />);
    await screen.findByRole("heading", { name: "Schedule" });

    // The date of the day shown sits above its sessions, and follows the chosen tab.
    expect(
      screen.getByRole("heading", { level: 3, name: "Thu 3 Dec 2026" }),
    ).toBeInTheDocument();

    const day = within(screen.getByRole("tabpanel"));
    expect(day.getByText("Opening Keynote")).toBeInTheDocument();
    expect(day.getByText("09:30")).toBeInTheDocument();
    expect(day.getByText("60 min")).toBeInTheDocument();
    expect(day.getByText(/Main Hall/)).toBeInTheDocument();
    expect(day.queryByText("Hands-on Workshop")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Fri 4" }));

    expect(
      screen.getByRole("heading", { level: 3, name: "Fri 4 Dec 2026" }),
    ).toBeInTheDocument();
    const next = within(screen.getByRole("tabpanel"));
    expect(next.getByText("Hands-on Workshop")).toBeInTheDocument();
    expect(next.getByText("+ $500")).toBeInTheDocument();
    expect(next.queryByText("Opening Keynote")).not.toBeInTheDocument();
  });

  it("links each session to its own page under the event's link", async () => {
    const user = userEvent.setup();
    renderWithClient(<PublicEventDetail slug="summit" />);
    await screen.findByRole("heading", { name: "Schedule" });

    const day = within(screen.getByRole("tabpanel"));
    expect(day.getByRole("link", { name: "Opening Keynote" })).toHaveAttribute(
      "href",
      `/events/product-engineering-summit-2026/sessions/${SESSION_ONE}`,
    );

    await user.click(screen.getByRole("tab", { name: "Fri 4" }));
    expect(
      within(screen.getByRole("tabpanel")).getByRole("link", {
        name: "Hands-on Workshop",
      }),
    ).toHaveAttribute(
      "href",
      `/events/product-engineering-summit-2026/sessions/${SESSION_TWO}`,
    );
  });

  it("leaves a session without a time off the programme", async () => {
    renderWithClient(<PublicEventDetail slug="summit" />);
    await screen.findByRole("heading", { name: "Schedule" });

    expect(screen.queryByText("Unscheduled idea")).not.toBeInTheDocument();
  });

  it("lists each speaker once, linking to their page", async () => {
    renderWithClient(<PublicEventDetail slug="summit" />);
    const heading = await screen.findByRole("heading", {
      name: "Speakers (1)",
    });

    const section = within(heading.closest("section")!);
    expect(section.getByRole("link", { name: "Ananya Rao" })).toHaveAttribute(
      "href",
      "/speakers/ananya-rao",
    );
    expect(section.getByText("2 sessions")).toBeInTheDocument();
  });
});

describe("PublicEventDetail: starting from what the server loaded", () => {
  // staleTime 60 s = the app's own client, so initial data counts as fresh.
  const withServerCopy = (initialEvent?: PublicEventDetailDto) =>
    renderWithClient(
      <PublicEventDetail slug="summit" initialEvent={initialEvent} />,
      { staleTime: 60_000 },
    );

  it("shows the event at once, with no skeleton and no API call", () => {
    withServerCopy(detail());

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Product Engineering Summit 2026",
      }),
    ).toBeInTheDocument();
    expect(api.getPublic).not.toHaveBeenCalled();
  });

  it("records the event as recently viewed, like a fetched one", () => {
    localStorage.clear();
    withServerCopy(detail());

    expect(parseRecentEvents(localStorage.getItem(RECENT_EVENTS_KEY))).toEqual([
      expect.objectContaining({ slug: "product-engineering-summit-2026" }),
    ]);
    localStorage.clear();
  });

  it("asks the API when the server had no public event (a draft or a failure)", async () => {
    api.getPublic.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "No such event"),
    );
    withServerCopy(undefined);

    expect(
      await screen.findByRole("heading", {
        name: "We couldn't find that event",
      }),
    ).toBeInTheDocument();
    expect(api.getPublic).toHaveBeenCalledWith("summit");
  });

  it("asks the API when the server could not load it but the event exists", async () => {
    withServerCopy(undefined);

    expect(
      await screen.findByRole("heading", { level: 1 }),
    ).toBeInTheDocument();
    expect(api.getPublic).toHaveBeenCalledTimes(1);
  });
});

describe("PublicEventDetail: not found, error", () => {
  it("says so for an unknown or draft event, with a way back", async () => {
    api.getPublic.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "No such event"),
    );
    renderWithClient(<PublicEventDetail slug="nope" />);

    expect(
      await screen.findByRole("heading", {
        name: "We couldn't find that event",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse events" })).toHaveAttribute(
      "href",
      EVENT_ROUTES.browse,
    );
  });

  it("shows the server's message with a way to try again for any other failure", async () => {
    const user = userEvent.setup();
    api.getPublic.mockRejectedValueOnce(
      new ApiError(503, "UNAVAILABLE", "Try again in a moment"),
    );
    renderWithClient(<PublicEventDetail slug="summit" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't load this event",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Try again in a moment",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await screen.findByRole("heading", { level: 1 });
    expect(api.getPublic).toHaveBeenCalledTimes(2);
  });

  describe("recently viewed (listed on the /offline page)", () => {
    afterEach(() => localStorage.clear());

    const stored = () =>
      parseRecentEvents(localStorage.getItem(RECENT_EVENTS_KEY));

    it("remembers an event once it has loaded", async () => {
      renderWithClient(<PublicEventDetail slug="summit" />);
      await screen.findByRole("heading", { level: 1 });

      expect(stored()).toEqual([
        expect.objectContaining({
          slug: "product-engineering-summit-2026",
          title: "Product Engineering Summit 2026",
        }),
      ]);
    });

    it("does not remember an event that is still loading", () => {
      api.getPublic.mockReturnValue(new Promise(() => {}));
      renderWithClient(<PublicEventDetail slug="summit" />);

      expect(stored()).toEqual([]);
    });

    it("does not remember an event that could not be loaded (unknown link, draft, no connection)", async () => {
      api.getPublic.mockRejectedValue(
        new ApiError(404, "NOT_FOUND", "Event not found"),
      );
      renderWithClient(<PublicEventDetail slug="nope" />);
      await screen.findByRole("heading", {
        name: "We couldn't find that event",
      });

      expect(stored()).toEqual([]);
    });
  });
});
