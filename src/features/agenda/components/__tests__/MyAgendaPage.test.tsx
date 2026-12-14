/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { agendaApiService } from "../../api/agenda-api.service";
import { agendaQueryKeys } from "../../hooks/agenda-cache";
import { agendaSessions, ist, NOW, session } from "../../__fixtures__/agenda";
import type { AgendaLinks, AgendaSession } from "../../types/agenda.types";
import { reorderGroup } from "../../utils/agenda-plan";
import { MyAgendaPage, MyAgendaView } from "../MyAgendaPage";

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

// The Google Calendar section has its own tests (it reads the address and calls its own API).
jest.mock("../../../calendar", () => ({ GoogleCalendarSection: () => null }));

const links: AgendaLinks = { tickets: "/my-tickets", browseEvents: "/events" };

type ViewProps = Partial<Parameters<typeof MyAgendaView>[0]>;

/** Holds the agenda the way the API would: a removal, an undo and a reorder change the list. */
function Harness({
  initial = agendaSessions,
  ...props
}: ViewProps & { initial?: AgendaSession[] }) {
  const [sessions, setSessions] = useState(initial);
  return (
    <MyAgendaView
      links={links}
      now={NOW}
      sessions={sessions}
      onRemove={(id) => setSessions((s) => s.filter((x) => x.id !== id))}
      onRestore={(id) => {
        const back = initial.find((x) => x.id === id);
        if (back) setSessions((s) => [...s, back]);
      }}
      onSaveOrder={async (groups) => {
        for (const ids of groups) {
          setSessions((s) =>
            reorderGroup(
              s.map((x) => x.id),
              ids,
            ).flatMap((id) => s.filter((x) => x.id === id)),
          );
        }
      }}
      onExport={jest.fn()}
      {...props}
    />
  );
}

const next = () =>
  userEvent.click(screen.getByRole("button", { name: "Next day" }));
const stat = (label: string) => screen.getByText(label).nextSibling;
const dateButton = (name: RegExp) => screen.getByRole("button", { name });

describe("MyAgendaView: the numbers", () => {
  it("counts the whole agenda, whatever the event", () => {
    render(<Harness />);
    expect(stat("Sessions planned")).toHaveTextContent("7");
    expect(stat("Time planned")).toHaveTextContent("6 h 15 min");
    expect(stat("Seats booked")).toHaveTextContent("5");
    expect(stat("Clash to resolve")).toHaveTextContent("1");
  });

  it("links to the Build page", () => {
    render(<Harness />);
    expect(screen.getByRole("link", { name: "Add sessions" })).toHaveAttribute(
      "href",
      "/my-agenda/build",
    );
  });
});

describe("MyAgendaView: one date at a time", () => {
  it("opens on the next planned day and lists only that date's sessions", () => {
    render(<Harness />);
    expect(dateButton(/Wed 9 Dec 2026/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: /Wed 9 Dec 2026/ }),
    ).toHaveTextContent("5 sessions planned");
    expect(
      screen.queryByText("Platform Teams at Scale"),
    ).not.toBeInTheDocument();
  });

  it("opens on today when something is planned today", () => {
    render(<Harness now="2026-12-19T08:00:00.000Z" />);
    expect(dateButton(/Sat 19 Dec 2026/)).toBeInTheDocument();
    expect(
      screen.getByText("Design Tokens Across Platforms"),
    ).toBeInTheDocument();
  });

  it("names the event on every card, because a date can hold several events", () => {
    render(<Harness />);
    expect(
      screen.getAllByText("Product Engineering Summit 2026").length,
    ).toBeGreaterThan(0);
  });

  it("moves a day at a time", async () => {
    render(<Harness />);
    await next();
    expect(dateButton(/Thu 10 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByText("Platform Teams at Scale")).toBeInTheDocument();
  });

  it("says when a day has nothing planned", async () => {
    render(<Harness />);
    await next();
    await next();
    expect(
      screen.getByText("Nothing planned for Fri 11 Dec"),
    ).toBeInTheDocument();
  });

  it("goes back to today and cannot go before today", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(
      screen.getByText("Nothing planned for Mon 7 Dec"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous day" })).toBeDisabled();
  });

  it("marks the days with planned sessions in the calendar", async () => {
    render(<Harness />);
    await userEvent.click(dateButton(/Wed 9 Dec 2026/));
    expect(screen.getByText("Has sessions in your agenda")).toBeInTheDocument();
    expect(
      screen.getByText(
        /You can pick days from Mon 7 Dec 2026 to Thu 7 Jan 2027/,
      ),
    ).toBeInTheDocument();
  });

  it("shows free time between sessions", () => {
    render(<Harness />);
    expect(screen.getByText(/Free · 10:30–11:30 · 1 h/)).toBeInTheDocument();
  });
});

describe("MyAgendaView: a clash", () => {
  it("groups overlapping sessions with a first choice and a backup", () => {
    render(<Harness />);
    const clash = screen.getByRole("region", { name: /Clash 11:30–12:30/ });
    expect(within(clash).getAllByText("1st choice")).toHaveLength(1);
    expect(within(clash).getAllByText("Backup")).toHaveLength(1);
    expect(
      screen.getByText(/2 sessions overlap on Wed 9 Dec/),
    ).toBeInTheDocument();
  });

  it("only drafts a re-ranking, and sends the whole group once Save order is pressed", async () => {
    const onSaveOrder = jest.fn().mockResolvedValue(undefined);
    render(<Harness onSaveOrder={onSaveOrder} />);

    await userEvent.click(
      screen.getByRole("button", { name: "Make first choice" }),
    );
    expect(onSaveOrder).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Unsaved order: 1 clash re-ranked/),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save order" }));

    expect(onSaveOrder).toHaveBeenCalledTimes(1);
    expect(onSaveOrder).toHaveBeenCalledWith([["edge", "a11y"]]);
    await waitFor(() =>
      expect(screen.queryByText(/Unsaved order/)).not.toBeInTheDocument(),
    );
  });

  it("sends nothing when the order is put back, and Discard throws the draft away", async () => {
    const onSaveOrder = jest.fn().mockResolvedValue(undefined);
    render(<Harness onSaveOrder={onSaveOrder} />);

    await userEvent.click(
      screen.getByRole("button", { name: "Make first choice" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));

    expect(screen.queryByText(/Unsaved order/)).not.toBeInTheDocument();
    const clash = screen.getByRole("region", { name: /Clash 11:30–12:30/ });
    expect(within(clash).getAllByRole("listitem")[0]).toHaveTextContent(
      "Designing Accessible Data Tables",
    );
    expect(onSaveOrder).not.toHaveBeenCalled();
  });

  it("keeps the draft when saving fails, so the person can try again", async () => {
    const onSaveOrder = jest.fn().mockRejectedValue(new Error("down"));
    render(<Harness onSaveOrder={onSaveOrder} />);

    await userEvent.click(
      screen.getByRole("button", { name: "Make first choice" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save order" }));

    expect(
      await screen.findByRole("button", { name: "Save order" }),
    ).toBeEnabled();
    expect(screen.getByText(/Unsaved order/)).toBeInTheDocument();
  });

  it("swaps the first choice, and the numbers follow", async () => {
    render(<Harness />);
    await userEvent.click(
      screen.getByRole("button", { name: "Make first choice" }),
    );
    const clash = screen.getByRole("region", { name: /Clash 11:30–12:30/ });
    const [first] = within(clash).getAllByRole("listitem");
    expect(first).toHaveTextContent("Edge Rendering Explained");
    expect(first).toHaveTextContent("1st choice");
    // Edge Rendering (1 h) now counts instead of the 45 min talk.
    expect(stat("Time planned")).toHaveTextContent("6 h 30 min");
  });

  it("has a drag handle with a name for each session of the clash", () => {
    render(<Harness />);
    expect(
      screen.getByRole("button", { name: "Reorder Edge Rendering Explained" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Reorder Designing Accessible Data Tables",
      }),
    ).toBeInTheDocument();
  });

  it("clears the clash warning when one of the two is removed", async () => {
    render(<Harness />);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Remove Edge Rendering Explained from my agenda",
      }),
    );
    expect(screen.queryByText(/sessions overlap on/)).not.toBeInTheDocument();
    expect(stat("Clash to resolve")).toHaveTextContent("0");
  });
});

describe("MyAgendaView: remove and undo", () => {
  it("asks to remove, offers Undo, and asks to put it back", async () => {
    const onRemove = jest.fn();
    const onRestore = jest.fn();
    render(<Harness onRemove={onRemove} onRestore={onRestore} />);

    await userEvent.click(
      screen.getByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    );
    expect(onRemove).toHaveBeenCalledWith("mfe");
    expect(
      screen.getByRole("button", { name: "Undo" }).closest('[role="status"]'),
    ).toHaveTextContent("Removed Micro-frontends in Practice");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onRestore).toHaveBeenCalledWith("mfe");
    expect(
      screen.queryByRole("button", { name: "Undo" }),
    ).not.toBeInTheDocument();
  });
});

describe("MyAgendaView: seats", () => {
  it("sends a session that needs a seat to its page to book it", async () => {
    render(<Harness />);
    await next();
    expect(screen.getByRole("link", { name: "Book seat" })).toHaveAttribute(
      "href",
      "/events/summit/sessions/platform",
    );
  });

  it("blocks Book seat when it overlaps a seat already held, and says why", () => {
    const overlapping = session("panel", "15:00", "16:00", {
      title: "Design Systems at Scale",
      seat: "open",
      href: "/events/summit/sessions/panel",
    });
    render(<Harness initial={[...agendaSessions, overlapping]} />);

    expect(screen.getByRole("link", { name: "Book seat" })).toHaveAttribute(
      "href",
      "/events/summit/sessions/panel",
    );
    expect(
      screen.getByText(/Heads up: it overlaps your seat in Hands-on/),
    ).toBeInTheDocument();
  });

  it("links to My tickets", () => {
    render(<Harness />);
    expect(
      screen.getByRole("link", { name: "See my tickets" }),
    ).toHaveAttribute("href", "/my-tickets");
  });
});

describe("MyAgendaView: export", () => {
  it("exports first choices of every event, backups left out", async () => {
    const onExport = jest.fn();
    render(<Harness onExport={onExport} />);
    expect(
      screen.getByText(/Adds 6 sessions to your calendar/),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Download .ics file/ }),
    );
    const ics = onExport.mock.calls[0][0] as string;
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(6);
    expect(ics).toContain("Design Tokens Across Platforms");
    expect(ics).not.toContain("Edge Rendering Explained");
    expect(
      screen.getByText(/Calendar file ready: 6 sessions/),
    ).toBeInTheDocument();
  });

  it("shows the Google Calendar controls it is given, inside the export card", () => {
    render(<Harness googleCalendar={<p>Google controls</p>} />);
    const card = screen.getByRole("complementary", {
      name: "Export, seats and offline use",
    });
    expect(within(card).getByText("Google controls")).toBeInTheDocument();
  });

  it("shows no Google Calendar button when none is given, and no 'coming later' badge", () => {
    render(<Harness />);
    expect(
      screen.queryByRole("button", { name: /Google Calendar/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/coming later/)).not.toBeInTheDocument();
  });
});

describe("MyAgendaView: states", () => {
  it("shows the empty agenda", () => {
    render(<Harness initial={[]} />);
    expect(screen.getByText("Your agenda is empty")).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Add sessions" })) {
      expect(link).toHaveAttribute("href", "/my-agenda/build");
    }
  });

  it("says which sessions have no seat, and still lets them be removed", () => {
    render(
      <Harness
        initial={agendaSessions.map((s) =>
          s.id === "mfe" ? { ...s, seat: "open" } : s,
        )}
      />,
    );
    expect(screen.getByText("No seat in these sessions")).toBeInTheDocument();
    expect(
      screen.getByText(/You hold no seat in Micro-frontends in Practice/),
    ).toBeInTheDocument();
    // Without a seat it can still be removed: otherwise it would stay in its clash group and make
    // every reorder of that group fail.
    expect(
      screen.getByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", {
        name: "Remove Opening Keynote: The State of Product Engineering from my agenda",
      }),
    ).toBeEnabled();
    // And the way to get a seat is one click away.
    expect(screen.getByRole("link", { name: "Book seat" })).toHaveAttribute(
      "href",
      "/events/summit/sessions/mfe",
    );
  });

  it("shows a saving notice and pauses every change while a change is on its way", () => {
    render(<Harness isSaving />);
    expect(screen.getByText("Saving your change…")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Make first choice" }),
    ).toBeDisabled();
  });

  it("shows no saving notice when nothing is being saved", () => {
    render(<Harness />);
    expect(screen.queryByText("Saving your change…")).not.toBeInTheDocument();
  });

  it("pauses changes while offline but still allows the export", () => {
    render(<Harness offline />);
    expect(screen.getByText("You are offline")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add sessions" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Download .ics file/ }),
    ).toBeEnabled();
  });

  it("says WHEN the offline copy was saved, on the banner and in the sidebar (not the current time)", () => {
    // NOW is 7 Dec 09:00 IST; the copy is from the 5th.
    render(<Harness offline savedAt={ist("2026-12-05", "18:20")} />);

    expect(
      screen.getByText(/Showing your agenda saved Sat 5 Dec 2026, 18:20\./),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Last synced Sat 5 Dec 2026, 18:20\./),
    ).toBeInTheDocument();
  });

  it("says 'today' when the copy was saved the same day", () => {
    render(<Harness offline savedAt={ist("2026-12-07", "08:40")} />);

    expect(
      screen.getByText(/Showing your agenda saved today, 08:40\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/Last synced today, 08:40\./)).toBeInTheDocument();
  });

  it("makes an ended event read only", () => {
    render(
      <Harness
        initial={agendaSessions.map((s) => ({ ...s, eventEnded: true }))}
      />,
    );
    expect(screen.getByText("This event has ended")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    ).toBeDisabled();
  });

  it("shows why a change failed", () => {
    render(<Harness actionError="This session is already over" />);
    expect(
      screen.getByText("We could not save that change"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This session is already over"),
    ).toBeInTheDocument();
  });

  it("shows a cancelled session as cancelled", () => {
    render(
      <Harness
        initial={agendaSessions.map((s) =>
          s.id === "mfe" ? { ...s, cancelled: true } : s,
        )}
      />,
    );
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText(/Cancelled by the organiser/)).toBeInTheDocument();
  });
});

describe("MyAgendaPage: reading and changing through the API", () => {
  const dto = (id: string, extra: object = {}) => ({
    id,
    eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    eventSlug: "summit",
    eventTitle: "Summit",
    title: `Talk ${id}`,
    type: "talk" as const,
    mode: "in_person" as const,
    startsAt: "2026-12-09T11:30:00.000Z",
    endsAt: "2026-12-09T12:15:00.000Z",
    hall: null,
    speakers: [],
    seat: "booked" as const,
    capacity: null,
    cancelled: false,
    eventRegistered: true,
    eventEnded: false,
    position: null,
    addedAt: "2026-12-05T10:00:00.000Z",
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
        <MyAgendaPage links={links} onExport={jest.fn()} />
      </QueryClientProvider>,
    );
  }

  beforeEach(() => jest.resetAllMocks());

  it("shows the skeleton while loading, then the agenda", async () => {
    api.listAgenda.mockResolvedValue([dto("a")]);
    renderPage();

    expect(
      screen.getByRole("status", { name: "Loading your agenda" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Talk a")).toBeInTheDocument();
    expect(api.listAgenda).toHaveBeenCalledWith();
  });

  it("offline, shows the agenda it holds and the time it was REALLY fetched (a stored copy is not new)", async () => {
    // What a restored copy looks like: data from 1 Dec, and no answer from the server now.
    api.listAgenda.mockRejectedValue(
      new ApiError(0, "NETWORK_ERROR", "No connection"),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(agendaQueryKeys.mine, [dto("a")], {
      updatedAt: Date.parse("2026-12-01T05:00:00.000Z"),
    });
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
    try {
      render(
        <QueryClientProvider client={queryClient}>
          <MyAgendaPage links={links} onExport={jest.fn()} />
        </QueryClientProvider>,
      );

      // The refresh really failed (the copy is stale, so it was asked for), and the copy stays.
      await waitFor(() =>
        expect(queryClient.getQueryState(agendaQueryKeys.mine)?.status).toBe(
          "error",
        ),
      );
      expect(screen.getByText("Talk a")).toBeInTheDocument();
      expect(
        screen.queryByText("We could not load your agenda"),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText(/Showing your agenda saved Tue 1 Dec 2026, 10:30\./),
      ).toBeInTheDocument();
    } finally {
      Reflect.deleteProperty(navigator, "onLine");
    }
  });

  it("online, a refresh the server REFUSES shows the error, not the old copy (only 'no connection' falls back)", async () => {
    api.listAgenda.mockRejectedValue(
      new ApiError(500, "INTERNAL_ERROR", "Server error"),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(agendaQueryKeys.mine, [dto("a")], {
      updatedAt: Date.parse("2026-12-01T05:00:00.000Z"),
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MyAgendaPage links={links} onExport={jest.fn()} />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText("We could not load your agenda"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Talk a")).not.toBeInTheDocument();
  });

  it("shows an error with Try again, and reads again on it", async () => {
    api.listAgenda.mockRejectedValueOnce(new Error("down"));
    api.listAgenda.mockResolvedValue([dto("a")]);
    renderPage();

    expect(
      await screen.findByText("We could not load your agenda"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Talk a")).toBeInTheDocument();
  });

  it("removes a session through the API and reads the agenda again", async () => {
    api.listAgenda.mockResolvedValueOnce([
      dto("a"),
      dto("b", {
        startsAt: "2026-12-09T15:00:00.000Z",
        endsAt: "2026-12-09T16:00:00.000Z",
      }),
    ]);
    api.listAgenda.mockResolvedValue([dto("a")]);
    api.removeFromAgenda.mockResolvedValue(undefined);
    renderPage();

    await userEvent.click(
      await screen.findByRole("button", {
        name: "Remove Talk b from my agenda",
      }),
    );

    expect(api.removeFromAgenda).toHaveBeenCalledWith("b");
    await waitFor(() =>
      expect(
        screen.queryByText("Talk b", { selector: "p" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("shows the server's reason when a removal is refused", async () => {
    api.listAgenda.mockResolvedValue([dto("a")]);
    const { ApiError } = jest.requireActual(
      "../../../../core/api-client/base-api.service",
    );
    api.removeFromAgenda.mockRejectedValue(
      new ApiError(
        409,
        "EVENT_ENDED",
        "The event has ended: your agenda for it can no longer be changed",
      ),
    );
    renderPage();

    await userEvent.click(
      await screen.findByRole("button", {
        name: "Remove Talk a from my agenda",
      }),
    );

    expect(
      await screen.findByText(
        /The event has ended: your agenda for it can no longer be changed/,
      ),
    ).toBeInTheDocument();
  });
});
