/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { sampleOverview } from "../../utils/polls-overview.sample";
import { PollsOverview } from "../PollsOverview";

const SCALING = "Scaling Next.js Applications: Lessons from Production";
const RENDERING = "Which rendering strategy do you use most in production?";

/** An event's card, found by its heading. */
const card = (title: string) =>
  within(screen.getByRole("region", { name: title }));

describe("PollsOverview: rows and the Live now strip", () => {
  it("points the Live now card at the session's Polls tab, with the open poll named", () => {
    render(<PollsOverview role="organizer" />);

    const strip = within(screen.getByRole("region", { name: "Live now" }));
    const link = strip.getByRole("link", { name: new RegExp(SCALING) });

    expect(link).toHaveAttribute(
      "href",
      "/organizer/events/evt-summit/sessions/a1f3c9d2-1b7e-4c55-9a10-5d2f6e8b0a01?tab=polls",
    );
    expect(within(link).getByText(RENDERING)).toBeInTheDocument();
    expect(within(link).getByText("View live results")).toBeInTheDocument();
    expect(
      within(link).getByText(/186 votes · 81% of the 231/),
    ).toBeInTheDocument();
  });

  it("shows a session as a row with its poll counts, and no poll, option or result", () => {
    render(<PollsOverview role="organizer" />);

    const summit = card("Product Engineering Summit 2026");
    const row = summit.getByRole("link", { name: new RegExp(SCALING) });

    expect(within(row).getByText("5 polls")).toBeInTheDocument();
    expect(
      within(row).getByText("1 open · 2 closed · 2 draft"),
    ).toBeInTheDocument();
    expect(within(row).getByText("532")).toBeInTheDocument();
    // A session with no polls says so and invites a first one.
    const handsOn = summit.getByRole("link", { name: /Hands-on/ });
    expect(within(handsOn).getByText("No polls yet")).toBeInTheDocument();
    expect(within(handsOn).getByText("Create a poll")).toBeInTheDocument();
    // The poll itself lives on the session's tab, not here.
    expect(screen.queryByText("Server-side rendering (SSR)")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Open poll|Close poll/ }),
    ).toBeNull();
  });
});

describe("PollsOverview: the organizer", () => {
  it("shows the organizer's figures and links rows through the event", () => {
    render(<PollsOverview role="organizer" />);

    expect(screen.getByText("Open polls now")).toBeInTheDocument();
    expect(screen.getByText("Average reach")).toBeInTheDocument();
    expect(screen.queryByLabelText("Organizer")).toBeNull();
    // Admin-only: the organizer is not named on the organizer's own page.
    expect(screen.queryByText("Kinetic Events")).toBeNull();

    const keynote = card("Product Engineering Summit 2026").getByRole("link", {
      name: /Opening Keynote/,
    });
    expect(keynote).toHaveAttribute(
      "href",
      "/organizer/events/evt-summit/sessions/ses-keynote?tab=polls",
    );
  });

  it("lists only the events the organizer runs", () => {
    render(<PollsOverview role="organizer" />);

    expect(
      screen.getByRole("region", { name: "Product Engineering Summit 2026" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Design Systems Engineering Day" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Frontend Futures 2026" }),
    ).toBeNull();
  });
});

describe("PollsOverview: the admin", () => {
  it("shows every event, with the organizer named on each", () => {
    render(<PollsOverview role="admin" />);

    expect(screen.getByText("Events using polls")).toBeInTheDocument();
    expect(
      card("Frontend Futures 2026").getByText("Brightside Events"),
    ).toBeInTheDocument();
    expect(
      card("Product Engineering Summit 2026").getByText("Kinetic Events"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Data Engineering Conference 2027" }),
    ).toBeInTheDocument();
  });

  it("narrows to one organizer's events", async () => {
    const user = userEvent.setup();
    render(<PollsOverview role="admin" />);

    await user.selectOptions(
      screen.getByLabelText("Organizer"),
      "Kinetic Events",
    );

    expect(
      screen.getByRole("region", { name: "Design Systems Engineering Day" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Frontend Futures 2026" }),
    ).toBeNull();
  });
});

describe("PollsOverview: filters", () => {
  it("counts the sessions of each status in the tabs", () => {
    render(<PollsOverview role="admin" />);

    expect(screen.getByRole("tab", { name: /All sessions/ })).toHaveTextContent(
      "16",
    );
    expect(screen.getByRole("tab", { name: /Live now/ })).toHaveTextContent(
      "3",
    );
    expect(screen.getByRole("tab", { name: /Upcoming/ })).toHaveTextContent(
      "6",
    );
    expect(screen.getByRole("tab", { name: /Ended/ })).toHaveTextContent("7");
  });

  it("keeps only the sessions of the chosen status and the events that have them", async () => {
    const user = userEvent.setup();
    render(<PollsOverview role="admin" />);

    await user.click(screen.getByRole("tab", { name: /Upcoming/ }));

    expect(
      screen.getByRole("region", { name: "Data Engineering Conference 2027" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Frontend Futures 2026" }),
    ).toBeNull();
    expect(
      card("Product Engineering Summit 2026").getAllByRole("listitem"),
    ).toHaveLength(3);
  });

  it("says so when nothing matches, and clears the filters", async () => {
    const user = userEvent.setup();
    render(<PollsOverview role="admin" />);

    await user.click(screen.getByRole("tab", { name: /Live now/ }));
    await user.selectOptions(
      screen.getByLabelText("Event"),
      "Frontend Futures 2026",
    );
    expect(
      screen.getByText("No sessions match these filters"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(
      screen.getByRole("region", { name: "Frontend Futures 2026" }),
    ).toBeInTheDocument();
  });
});

describe("PollsOverview: states", () => {
  it("shows a skeleton while loading, and no figures", () => {
    render(<PollsOverview role="organizer" state="loading" />);

    expect(
      screen.getByRole("status", { name: "Loading polls" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Votes collected")).toBeNull();
  });

  it("says it could not load, and tries again on request", async () => {
    const user = userEvent.setup();
    const onRetry = jest.fn();
    render(<PollsOverview role="organizer" state="error" onRetry={onRetry} />);

    expect(
      screen.getByText("We could not load your polls"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("tells an organizer with no events where to go", () => {
    render(
      <PollsOverview
        role="organizer"
        events={[]}
        emptyAction={{ href: "/organizer/events", label: "Go to My events" }}
      />,
    );

    expect(screen.getByText("No events with sessions yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to My events" }),
    ).toHaveAttribute("href", "/organizer/events");
    expect(screen.queryByText("Votes collected")).toBeNull();
  });

  it("explains an event whose sessions have no polls", () => {
    const [summit] = sampleOverview("admin");
    const quiet = {
      ...summit,
      sessions: summit.sessions.map((session) => ({
        ...session,
        status: "ended" as const,
        polls: { open: 0, closed: 0, draft: 0 },
        votes: null,
        reach: null,
        openPoll: null,
      })),
    };
    render(<PollsOverview role="admin" events={[quiet]} />);

    expect(screen.getByText(/No polls in this event yet/)).toBeInTheDocument();
  });
});
