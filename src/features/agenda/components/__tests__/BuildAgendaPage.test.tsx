/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AgendaLinks } from "../../types/agenda.types";
import { BuildAgendaPage } from "../BuildAgendaPage";

const links: AgendaLinks = {
  tickets: "/my-tickets",
  browseEvents: "/events",
  signIn: "/login",
  signUp: "/signup",
};

function renderPage() {
  return render(<BuildAgendaPage links={links} />);
}

const programme = () =>
  screen.getByRole("region", { name: "Product Engineering Summit 2026" });
const panel = () => screen.getByRole("region", { name: /^Your agenda,/ });

describe("BuildAgendaPage: the day's programme", () => {
  it("opens on the first day with sessions and lists them in time order", () => {
    renderPage();
    expect(
      screen.getByRole("heading", { level: 1, name: "Build your agenda" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Wed 9 Dec 2026")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Product Engineering Summit 2026 · 9 sessions on Wed 9 Dec",
      }),
    ).toBeInTheDocument();
    const rows = within(programme()).getAllByRole("listitem");
    expect(rows).toHaveLength(9);
    expect(rows[0]).toHaveTextContent("Opening Keynote");
  });

  it("marks what is already in the agenda as Added", () => {
    renderPage();
    const keynote = within(programme())
      .getAllByRole("listitem")
      .find((row) => row.textContent?.includes("Opening Keynote"));
    expect(keynote).toHaveTextContent("Added");
  });

  it("writes an overlap out, with the other session and when", () => {
    renderPage();
    expect(
      screen.getAllByText(
        "Overlaps Opening Keynote: The State of Product Engineering (until 10:30)",
      ),
    ).toHaveLength(2);
    expect(
      screen.getByText(
        "Overlaps Hands-on: Type-safe APIs with TypeScript and Zod (from 14:00)",
      ),
    ).toBeInTheDocument();
  });

  it("shows the agenda of the day in the panel, with its clash", () => {
    renderPage();
    expect(
      within(panel()).getByText("Your agenda · Wed 9 Dec"),
    ).toBeInTheDocument();
    expect(within(panel()).getByText("5 planned")).toBeInTheDocument();
    expect(
      within(panel()).getByText(/Clash · 11:30–12:30/),
    ).toBeInTheDocument();
  });
});

describe("BuildAgendaPage: adding", () => {
  it("adds a session that does not overlap, at once, without asking", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(within(panel()).getByText("1 planned")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Add: Observability for Frontend Teams",
      }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(panel()).getByText("2 planned")).toBeInTheDocument();
  });

  it("asks before adding one that overlaps, and adds it on Add anyway", async () => {
    renderPage();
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
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add anyway" }),
    );
    expect(within(panel()).getByText("6 planned")).toBeInTheDocument();
  });

  it("leaves the agenda alone on Cancel", async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Add: Measuring Developer Experience",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(within(panel()).getByText("5 planned")).toBeInTheDocument();
  });

  it("removes a session from the programme row", async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Added: Micro-frontends in Practice. Remove from my agenda",
      }),
    );
    expect(within(panel()).getByText("4 planned")).toBeInTheDocument();
  });

  it("has a drag handle with a name on every session not yet added", () => {
    renderPage();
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
});

describe("BuildAgendaPage: seats", () => {
  it("blocks Book seat when it overlaps a seat already held, and says why", () => {
    renderPage();
    const row = within(programme())
      .getAllByRole("listitem")
      .find((item) => item.textContent?.includes("Design Systems at Scale"));
    expect(row).toBeDefined();
    expect(
      within(row!).getByRole("button", { name: "Book seat" }),
    ).toBeDisabled();
    expect(row).toHaveTextContent(
      /You cannot book a seat: it overlaps your seat in Hands-on/,
    );
    expect(
      within(row!).getByRole("button", {
        name: "Add to agenda: Design Systems at Scale",
      }),
    ).toBeEnabled();
  });
});

describe("BuildAgendaPage: choosing a day", () => {
  it("moves a day at a time and back to today", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(screen.getByText("Thu 10 Dec 2026")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByText("Mon 7 Dec 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous day" })).toBeDisabled();
  });

  it("says when a day has no sessions and opens the calendar", async () => {
    renderPage();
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
    renderPage();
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

describe("BuildAgendaPage: search", () => {
  const search = (text: string) =>
    userEvent.type(
      screen.getByRole("searchbox", { name: "Search my events" }),
      text,
    );

  it("ignores the date and shows each result's own day and start time", async () => {
    renderPage();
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

  it("explains which sessions are searched, and when a later event appears", async () => {
    renderPage();
    await search("accessible");
    expect(
      screen.getByText(
        /Only sessions from 7 Dec 2026 to 7 Jan 2027 are searched\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Data Engineering Conference 2027 starts on 9 Jan 2027, so its sessions appear from 9 Dec 2026\./,
      ),
    ).toBeInTheDocument();
  });

  it("says when nothing matches and clears the search", async () => {
    renderPage();
    await search("kubernetes");
    expect(
      screen.getByText("No sessions match “kubernetes”"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Wed 9 Dec 2026")).toBeInTheDocument();
    expect(
      screen.getByRole("searchbox", { name: "Search my events" }),
    ).toHaveValue("");
  });
});

describe("BuildAgendaPage: states", () => {
  it("points to Browse events when the person is registered for none", async () => {
    renderPage();
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Preview state" }),
      screen.getByRole("option", { name: "Registered for no event" }),
    );
    expect(screen.getByText("Nothing to plan yet")).toBeInTheDocument();
  });

  it("links back to My agenda", () => {
    renderPage();
    expect(
      screen.getByRole("link", { name: "Done, view my agenda" }),
    ).toHaveAttribute("href", "/my-agenda");
  });
});
