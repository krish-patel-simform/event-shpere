/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AgendaLinks } from "../../types/agenda.types";
import { MyAgendaPage } from "../MyAgendaPage";

const links: AgendaLinks = {
  tickets: "/my-tickets",
  browseEvents: "/events",
  signIn: "/login",
  signUp: "/signup",
};

function renderPage(props: Partial<Parameters<typeof MyAgendaPage>[0]> = {}) {
  return render(<MyAgendaPage links={links} {...props} />);
}

const tab = (name: RegExp) => screen.getByRole("tab", { name });
const preview = () => screen.getByRole("combobox", { name: "Preview state" });

describe("MyAgendaPage: the numbers and the days", () => {
  it("shows the plan of the first event with its numbers", () => {
    renderPage();
    expect(
      screen.getByRole("heading", { level: 1, name: "My agenda" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Convention Centre, Pune/)).toBeInTheDocument();
    expect(screen.getByText("Sessions planned").nextSibling).toHaveTextContent(
      "6",
    );
    expect(screen.getByText("Time planned").nextSibling).toHaveTextContent(
      "5 h 30 min",
    );
    expect(screen.getByText("Seats booked").nextSibling).toHaveTextContent("3");
    expect(screen.getByText("Clash to resolve").nextSibling).toHaveTextContent(
      "1",
    );
  });

  it("has a tab per day with how many sessions it holds", () => {
    renderPage();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(tab(/Wed 9 Dec/)).toHaveTextContent("5");
    expect(tab(/Thu 10 Dec/)).toHaveTextContent("1");
    expect(tab(/Fri 11 Dec/)).toHaveTextContent("0");
    expect(tab(/Wed 9 Dec/)).toHaveAttribute("aria-selected", "true");
  });

  it("shows free time between sessions", () => {
    renderPage();
    expect(screen.getByText(/Free · 10:30–11:30 · 1 h/)).toBeInTheDocument();
  });

  it("says what a day with nothing planned still holds", async () => {
    renderPage();
    await userEvent.click(tab(/Fri 11 Dec/));
    expect(
      screen.getByText("Nothing planned for Fri 11 Dec"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/6 sessions are scheduled this day/),
    ).toBeInTheDocument();
  });

  it("links to the Build page", () => {
    renderPage();
    expect(screen.getByRole("link", { name: "Add sessions" })).toHaveAttribute(
      "href",
      "/my-agenda/build",
    );
  });
});

describe("MyAgendaPage: a clash", () => {
  it("groups overlapping sessions with a first choice and a backup", () => {
    renderPage();
    const clash = screen.getByRole("region", { name: /Clash 11:30–12:30/ });
    expect(within(clash).getAllByText("1st choice")).toHaveLength(1);
    expect(within(clash).getAllByText("Backup")).toHaveLength(1);
    expect(
      screen.getByText(/2 sessions overlap on Wed 9 Dec/),
    ).toBeInTheDocument();
  });

  it("swaps the first choice with Make first choice, and the numbers follow", async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: "Make first choice" }),
    );
    const clash = screen.getByRole("region", { name: /Clash 11:30–12:30/ });
    const [first] = within(clash).getAllByRole("listitem");
    expect(first).toHaveTextContent("Edge Rendering Explained");
    expect(first).toHaveTextContent("1st choice");
    // Edge Rendering (1 h) now counts instead of the 45 min talk: 5 h 30 min becomes 5 h 45 min.
    expect(screen.getByText("Time planned").nextSibling).toHaveTextContent(
      "5 h 45 min",
    );
  });

  it("has a drag handle with a name for each session of the clash", () => {
    renderPage();
    expect(
      screen.getByRole("button", { name: "Reorder Edge Rendering Explained" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Reorder Designing Accessible Data Tables",
      }),
    ).toBeInTheDocument();
  });
});

describe("MyAgendaPage: remove and undo", () => {
  it("removes a session, offers Undo, and puts it back", async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    );
    expect(
      screen.getByRole("button", { name: "Undo" }).closest('[role="status"]'),
    ).toHaveTextContent("Removed Micro-frontends in Practice");
    expect(
      screen.queryByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    ).not.toBeInTheDocument();
    expect(tab(/Wed 9 Dec/)).toHaveTextContent("4");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(tab(/Wed 9 Dec/)).toHaveTextContent("5");
    expect(
      screen.queryByRole("button", { name: "Undo" }),
    ).not.toBeInTheDocument();
  });

  it("clears the clash warning when one of the two is removed", async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Remove Edge Rendering Explained from my agenda",
      }),
    );
    expect(screen.queryByText(/sessions overlap on/)).not.toBeInTheDocument();
    expect(screen.getByText("Clash to resolve").nextSibling).toHaveTextContent(
      "0",
    );
  });
});

describe("MyAgendaPage: seats", () => {
  it("books a seat for a session that needs one", async () => {
    renderPage();
    await userEvent.click(tab(/Thu 10 Dec/));
    await userEvent.click(screen.getByRole("button", { name: "Book seat" }));
    expect(screen.getByText("Seat booked")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Book seat" })).toBeNull();
    expect(screen.getByText("Seats booked").nextSibling).toHaveTextContent("4");
  });

  it("links to My tickets", () => {
    renderPage();
    expect(
      screen.getByRole("link", { name: "See my tickets" }),
    ).toHaveAttribute("href", "/my-tickets");
  });
});

describe("MyAgendaPage: export", () => {
  it("exports first choices only", async () => {
    const onExport = jest.fn();
    renderPage({ onExport });
    expect(
      screen.getByText(/Adds 5 sessions to your calendar/),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Download .ics file/ }),
    );
    expect(onExport).toHaveBeenCalledTimes(1);
    const ics = onExport.mock.calls[0][0] as string;
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(5);
    expect(ics).not.toContain("Edge Rendering Explained");
    expect(
      screen.getByText(/Calendar file ready: 5 sessions/),
    ).toBeInTheDocument();
  });

  it("keeps Google Calendar switched off until sign-in with Google exists", () => {
    renderPage();
    expect(
      screen.getByRole("button", { name: /Add to Google Calendar/ }),
    ).toBeDisabled();
  });
});

describe("MyAgendaPage: other events", () => {
  it("switches event and starts on that event's own days", async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: "Design Systems Engineering Day" }),
    );
    expect(screen.getByText("Your agenda is empty")).toBeInTheDocument();
  });
});

describe("MyAgendaPage: states", () => {
  const choose = (label: string) =>
    userEvent.selectOptions(
      preview(),
      screen.getByRole("option", { name: label }),
    );

  it("shows the empty agenda", async () => {
    renderPage();
    await choose("Empty agenda");
    expect(screen.getByText("Your agenda is empty")).toBeInTheDocument();
    // One in the page header and one in the empty state, both to the Build page.
    for (const link of screen.getAllByRole("link", { name: "Add sessions" })) {
      expect(link).toHaveAttribute("href", "/my-agenda/build");
    }
  });

  it("shows loading and a failure with Try again", async () => {
    renderPage();
    await choose("Loading");
    expect(
      screen.getByRole("status", { name: "Loading your agenda" }),
    ).toBeInTheDocument();
    await choose("Could not load");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Sessions planned")).toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in", async () => {
    renderPage();
    await choose("Signed out");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(
      screen.getByRole("link", { name: "Create account" }),
    ).toHaveAttribute("href", "/signup");
  });

  it("lets someone without a ticket plan, and points to Register", async () => {
    renderPage();
    await choose("Not registered for the event");
    expect(
      screen.getByText("You can plan now and register later"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Register" })).toHaveAttribute(
      "href",
      "/events",
    );
    expect(screen.queryByText("Seat booked")).not.toBeInTheDocument();
  });

  it("points to Browse events when the person is registered for none", async () => {
    renderPage();
    await choose("Registered for no event");
    expect(screen.getByText("Nothing to plan yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse events" })).toHaveAttribute(
      "href",
      "/events",
    );
  });

  it("pauses changes while offline but still allows the export", async () => {
    renderPage();
    await choose("Offline");
    expect(screen.getByText("You are offline")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Download .ics file/ }),
    ).toBeEnabled();
  });

  it("makes an ended event read only and shows who attended", async () => {
    renderPage();
    await choose("Event has ended");
    expect(screen.getByText("This event has ended")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Remove Micro-frontends in Practice from my agenda",
      }),
    ).toBeDisabled();
    expect(screen.getAllByText("Attended").length).toBeGreaterThan(0);
  });

  it("shows what an organiser's change does to the agenda", async () => {
    renderPage();
    await choose("Organiser changed things");
    expect(
      screen.getByText(/Time changed\. Was 11:30–12:15\./),
    ).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText(/Cancelled by the organiser/)).toBeInTheDocument();
  });
});
