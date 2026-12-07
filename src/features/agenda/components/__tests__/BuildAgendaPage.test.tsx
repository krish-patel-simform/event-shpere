/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { agendaApiService } from "../../api/agenda-api.service";
import { agendaSessions, ist, NOW, session } from "../../__fixtures__/agenda";
import type { AgendaLinks, AgendaSession } from "../../types/agenda.types";
import { BuildAgendaPage, BuildAgendaView } from "../BuildAgendaPage";

jest.mock("../../api/agenda-api.service", () => ({
  agendaApiService: {
    listAgenda: jest.fn(),
    addToAgenda: jest.fn(),
    removeFromAgenda: jest.fn(),
    reorderAgenda: jest.fn(),
    listPlannableSessions: jest.fn(),
  },
}));
const api = jest.mocked(agendaApiService);

const links: AgendaLinks = { tickets: "/my-tickets", browseEvents: "/events" };

const friday = (
  id: string,
  from: string,
  to: string,
  extra: Partial<AgendaSession>,
) => ({
  ...session(id, from, to, extra),
  startsAt: ist("2026-12-11", from),
  endsAt: ist("2026-12-11", to),
});

/** What can be planned: everything in the agenda, plus sessions that are not in it yet. */
const plannable: AgendaSession[] = [
  ...agendaSessions,
  session("dx", "10:00", "10:45", {
    title: "Measuring Developer Experience",
    seat: "booked",
    speakers: ["Arjun Nair"],
  }),
  session("state", "13:30", "14:15", {
    title: "State Management Beyond Redux",
    seat: "booked",
  }),
  session("dsscale", "15:00", "16:00", {
    title: "Design Systems at Scale",
    format: "Panel",
    seat: "open",
    href: "/events/summit/sessions/dsscale",
  }),
  {
    ...session("obs", "10:00", "10:45", {
      title: "Observability for Frontend Teams",
      seat: "booked",
    }),
    startsAt: ist("2026-12-10", "10:00"),
    endsAt: ist("2026-12-10", "10:45"),
  },
  // Thursday, no seat yet and nothing to clash with: a seat comes first.
  {
    ...session("lab", "15:00", "16:00", {
      title: "Lab: Profiling React",
      format: "Workshop",
      seat: "open",
      href: "/events/summit/sessions/lab",
    }),
    startsAt: ist("2026-12-10", "15:00"),
    endsAt: ist("2026-12-10", "16:00"),
  },
  friday("charts", "10:00", "10:45", {
    seat: "booked",
    title: "Accessible Charts with ECharts",
    speakers: ["Priya Kulkarni"],
  }),
];

type ViewProps = Partial<Parameters<typeof BuildAgendaView>[0]>;

/** Holds the agenda the way the API would: an add and a remove change the list. */
function Harness(props: ViewProps) {
  const [agenda, setAgenda] = useState(agendaSessions);
  return (
    <BuildAgendaView
      plannable={plannable}
      agenda={agenda}
      now={NOW}
      onAdd={(id) => {
        const added = plannable.find((s) => s.id === id);
        if (added) setAgenda((current) => [...current, added]);
      }}
      onRemove={(id) =>
        setAgenda((current) => current.filter((s) => s.id !== id))
      }
      {...props}
    />
  );
}

const programme = () =>
  screen.getByRole("region", { name: "Product Engineering Summit 2026" });
const panel = () => screen.getByRole("region", { name: /^Your agenda,/ });
const next = () =>
  userEvent.click(screen.getByRole("button", { name: "Next day" }));
const search = (text: string) =>
  userEvent.type(
    screen.getByRole("searchbox", { name: "Search my events" }),
    text,
  );

describe("BuildAgendaView: the day's programme", () => {
  it("opens on the first day with sessions and lists them in time order", () => {
    render(<Harness />);
    expect(
      screen.getByRole("button", { name: /Wed 9 Dec 2026/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Product Engineering Summit 2026 · 8 sessions on Wed 9 Dec",
      }),
    ).toBeInTheDocument();
    const rows = within(programme()).getAllByRole("listitem");
    expect(rows).toHaveLength(8);
    expect(rows[0]).toHaveTextContent("Opening Keynote");
  });

  it("marks what is already in the agenda as Added", () => {
    render(<Harness />);
    const keynote = within(programme())
      .getAllByRole("listitem")
      .find((row) => row.textContent?.includes("Opening Keynote"));
    expect(keynote).toHaveTextContent("Added");
  });

  it("writes an overlap out, with the other session and when", () => {
    render(<Harness />);
    expect(
      screen.getByText(
        "Overlaps Opening Keynote: The State of Product Engineering (until 10:30)",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Overlaps Hands-on: Type-safe APIs with TypeScript and Zod (from 14:00)",
      ),
    ).toBeInTheDocument();
  });

  it("shows the agenda of the day in the panel, with its clash", () => {
    render(<Harness />);
    expect(
      within(panel()).getByText("Your agenda · Wed 9 Dec"),
    ).toBeInTheDocument();
    expect(within(panel()).getByText("5 planned")).toBeInTheDocument();
    expect(
      within(panel()).getByText(/Clash · 11:30–12:30/),
    ).toBeInTheDocument();
  });
});

describe("BuildAgendaView: adding and removing", () => {
  it("adds a session that does not overlap, at once, without asking", async () => {
    const onAdd = jest.fn();
    render(<Harness onAdd={onAdd} />);
    await next();

    await userEvent.click(
      screen.getByRole("button", {
        name: "Add: Observability for Frontend Teams",
      }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onAdd).toHaveBeenCalledWith("obs");
  });

  it("asks before adding one that overlaps, and adds it on Add anyway", async () => {
    const onAdd = jest.fn();
    render(<Harness onAdd={onAdd} />);

    await userEvent.click(
      screen.getByRole("button", {
        name: "Add: Measuring Developer Experience",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "This session overlaps another",
    });
    expect(dialog).toHaveTextContent("Measuring Developer Experience");
    expect(dialog).toHaveTextContent("Opening Keynote");
    expect(onAdd).not.toHaveBeenCalled();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add anyway" }),
    );
    expect(onAdd).toHaveBeenCalledWith("dx");
  });

  it("leaves the agenda alone on Cancel", async () => {
    const onAdd = jest.fn();
    render(<Harness onAdd={onAdd} />);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Add: Measuring Developer Experience",
      }),
    );

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onAdd).not.toHaveBeenCalled();
  });

  it("removes a session from the programme row", async () => {
    const onRemove = jest.fn();
    render(<Harness onRemove={onRemove} />);

    await userEvent.click(
      screen.getByRole("button", {
        name: "Added: Micro-frontends in Practice. Remove from my agenda",
      }),
    );

    expect(onRemove).toHaveBeenCalledWith("mfe");
  });

  it("has a drag handle on every session not yet added, and not on the added ones", () => {
    render(<Harness />);
    expect(
      screen.getByRole("button", {
        name: "Drag Measuring Developer Experience into your agenda",
      }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", {
        name: "Drag Micro-frontends in Practice into your agenda",
      }),
    ).toBeDisabled();
  });

  it("shows why the last change failed", () => {
    render(<Harness actionError="This session is already over" />);
    expect(
      screen.getByText("We could not save that change"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This session is already over"),
    ).toBeInTheDocument();
  });
});

describe("BuildAgendaView: a seat first, then add", () => {
  it("shows Book seat for a session with no seat, and does not let it be added yet", async () => {
    const onAdd = jest.fn();
    render(<Harness onAdd={onAdd} />);
    await next();
    const row = within(programme())
      .getAllByRole("listitem")
      .find((item) => item.textContent?.includes("Lab: Profiling React"))!;

    expect(
      within(row).getByRole("link", { name: "Book seat" }),
    ).toHaveAttribute("href", "/events/summit/sessions/lab");
    expect(
      within(row).getByRole("button", { name: "Add: Lab: Profiling React" }),
    ).toBeDisabled();
    expect(row).toHaveTextContent(
      "Book a seat first, then add it to your agenda.",
    );
    expect(
      within(row).getByRole("button", {
        name: "Drag Lab: Profiling React into your agenda",
      }),
    ).toBeDisabled();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("lets a session with a seat be added", async () => {
    const onAdd = jest.fn();
    render(<Harness onAdd={onAdd} />);
    await next();

    await userEvent.click(
      screen.getByRole("button", {
        name: "Add: Observability for Frontend Teams",
      }),
    );

    expect(onAdd).toHaveBeenCalledWith("obs");
  });
});

describe("BuildAgendaView: saving", () => {
  it("shows a saving notice and pauses add, remove and drag while a change is on its way", () => {
    render(<Harness isSaving />);

    expect(screen.getByText("Saving your change…")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Add: Measuring Developer Experience",
      }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", {
        name: "Added: Micro-frontends in Practice. Remove from my agenda",
      }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    ).toBeDisabled();
  });

  it("shows no notice when nothing is being saved", () => {
    render(<Harness />);
    expect(screen.queryByText("Saving your change…")).not.toBeInTheDocument();
  });
});

describe("BuildAgendaView: seats", () => {
  it("warns about an overlap with a held seat but still lets the person book", () => {
    render(<Harness />);
    const row = within(programme())
      .getAllByRole("listitem")
      .find((item) => item.textContent?.includes("Design Systems at Scale"))!;

    // The warning does not stop anyone: the seat can still be booked.
    expect(
      within(row).getByRole("link", { name: "Book seat" }),
    ).toHaveAttribute("href", "/events/summit/sessions/dsscale");
    expect(row).toHaveTextContent(
      /Heads up: it overlaps your seat in Hands-on/,
    );
    // No seat, so it cannot be added either.
    expect(
      within(row).getByRole("button", { name: "Add: Design Systems at Scale" }),
    ).toBeDisabled();
  });
});

describe("BuildAgendaView: choosing a day", () => {
  it("moves a day at a time and back to today", async () => {
    render(<Harness />);
    await next();
    expect(
      screen.getByRole("button", { name: /Thu 10 Dec 2026/ }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(
      screen.getByRole("button", { name: /Mon 7 Dec 2026/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous day" })).toBeDisabled();
  });

  it("says when a day has no sessions and opens the calendar", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByText("No sessions on Mon 7 Dec")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Open calendar" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Choose a day" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /You can pick days from Mon 7 Dec 2026 to Thu 7 Jan 2027/,
      ),
    ).toBeInTheDocument();
  });

  it("opens a calendar from the date button and closes it with Escape", async () => {
    render(<Harness />);
    await userEvent.click(
      screen.getByRole("button", { name: /Wed 9 Dec 2026/ }),
    );
    expect(
      screen.getByRole("dialog", { name: "Choose a day" }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Choose a day" }),
    ).not.toBeInTheDocument();
  });
});

describe("BuildAgendaView: search", () => {
  it("ignores the date and shows each result's own day and start time", async () => {
    render(<Harness />);
    await search("accessible");
    expect(
      screen.getByText(
        /2 results from your events\. Matches title, speaker and hall\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Wed 9 Dec 2026 · Starts 11:30"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Fri 11 Dec 2026 · Starts 10:00"),
    ).toBeInTheDocument();
  });

  it("says when nothing matches and clears the search", async () => {
    render(<Harness />);
    await search("kubernetes");
    expect(
      screen.getByText("No sessions match “kubernetes”"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(
      screen.getByRole("searchbox", { name: "Search my events" }),
    ).toHaveValue("");
    expect(
      screen.getByRole("button", { name: /Wed 9 Dec 2026/ }),
    ).toBeInTheDocument();
  });
});

describe("BuildAgendaPage: reading and changing through the API", () => {
  const dto = (id: string, extra: object = {}) => ({
    id,
    eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    eventSlug: "summit",
    eventTitle: "Summit",
    title: `Talk ${id}`,
    type: "talk" as const,
    mode: "in_person" as const,
    startsAt: "2099-12-09T11:30:00.000Z",
    endsAt: "2099-12-09T12:15:00.000Z",
    hall: null,
    speakers: [],
    seat: "booked" as const,
    capacity: null,
    cancelled: false,
    eventRegistered: true,
    eventEnded: false,
    ...extra,
  });

  function renderPage() {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <BuildAgendaPage links={links} />
      </QueryClientProvider>,
    );
  }

  beforeEach(() => jest.resetAllMocks());

  it("shows the skeleton while loading", () => {
    api.listPlannableSessions.mockReturnValue(new Promise(() => undefined));
    api.listAgenda.mockReturnValue(new Promise(() => undefined));
    renderPage();

    expect(
      screen.getByRole("status", { name: "Loading your agenda" }),
    ).toBeInTheDocument();
  });

  it("shows an error with Try again", async () => {
    api.listPlannableSessions.mockRejectedValue(new Error("down"));
    api.listAgenda.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText("We could not load your agenda"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("points to Browse events when there is nothing to plan", async () => {
    api.listPlannableSessions.mockResolvedValue([]);
    api.listAgenda.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("Nothing to plan yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse events" })).toHaveAttribute(
      "href",
      "/events",
    );
  });

  it("links back to My agenda", async () => {
    api.listPlannableSessions.mockResolvedValue([]);
    api.listAgenda.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByRole("link", { name: "Done, view my agenda" }),
    ).toHaveAttribute("href", "/my-agenda");
  });

  it("adds a session through the API and reads the lists again", async () => {
    // A session far ahead is outside the window: choose its day from the first marked day.
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const end = new Date(Date.now() + 2 * 86_400_000 + 3_600_000).toISOString();
    api.listPlannableSessions.mockResolvedValue([
      { ...dto("a", { startsAt: soon, endsAt: end }), inAgenda: false },
    ]);
    api.listAgenda.mockResolvedValue([]);
    api.addToAgenda.mockResolvedValue({
      ...dto("a", { startsAt: soon, endsAt: end }),
      position: null,
      addedAt: soon,
    });
    renderPage();

    await userEvent.click(
      await screen.findByRole("button", { name: "Add: Talk a" }),
    );

    expect(api.addToAgenda).toHaveBeenCalledWith("a");
    await waitFor(() => expect(api.listAgenda).toHaveBeenCalledTimes(2));
  });
});
