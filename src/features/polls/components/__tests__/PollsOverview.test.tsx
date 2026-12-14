/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { renderWithQuery } from "../../../../core/testing/query-client";
import type { OrganizerListItemDto } from "../../../organizer";
import { organizerApiService } from "../../../organizer";
import {
  dataDay,
  DATA_ID,
  KEYNOTE_ID,
  KINETIC,
  ORBIT,
  overviewAnswer,
  RENDERING,
  SUMMIT_ID,
  summit,
} from "../../__fixtures__/polls-overview";
import { pollApiService } from "../../api/poll-api.service";
import { PollsOverview } from "../PollsOverview";

jest.mock("../../api/poll-api.service", () => ({
  pollApiService: { getOverview: jest.fn() },
}));
// The admin's Organizer choices come from the organizers API.
jest.mock("../../../organizer/api/organizer-api.service", () => ({
  organizerApiService: { list: jest.fn() },
}));
const api = jest.mocked(pollApiService);
const organizersApi = jest.mocked(organizerApiService);

const SCALING = "Opening Keynote";

/** An event's card, found by its heading. */
const card = (title: string) =>
  within(screen.getByRole("region", { name: title }));

/** The query the last request asked for. */
const lastQuery = () => api.getOverview.mock.calls.at(-1)?.[0];

beforeEach(() => {
  jest.resetAllMocks();
  api.getOverview.mockResolvedValue(overviewAnswer([summit, dataDay]));
  organizersApi.list.mockResolvedValue({
    items: [
      { id: ORBIT.id, organizationName: ORBIT.name },
      { id: KINETIC.id, organizationName: KINETIC.name },
    ] as OrganizerListItemDto[],
    meta: { page: 1, pageSize: 50, total: 2 },
  });
});

async function setup(role: "organizer" | "admin" | "speaker" = "organizer") {
  const user = userEvent.setup();
  renderWithQuery(<PollsOverview role={role} />);
  await screen.findByRole("region", { name: summit.title });
  return user;
}

describe("PollsOverview: reading the overview from the API", () => {
  it("shows a skeleton until the answer is in, with no sample data and no figures", async () => {
    renderWithQuery(<PollsOverview role="organizer" />);

    expect(
      screen.getByRole("status", { name: "Loading polls" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Votes collected")).toBeNull();
    await screen.findByRole("region", { name: summit.title });
    expect(screen.queryByText("Sample data")).toBeNull();
    expect(screen.queryByText("Static")).toBeNull();
  });

  it("asks for the first five events of every tab, filtered by nothing", async () => {
    await setup("speaker");

    expect(api.getOverview).toHaveBeenCalledWith({
      page: 1,
      pageSize: 5,
    });
  });

  it.each(["organizer", "admin"] as const)(
    "asks only for the sessions that have polls on the %s's page",
    async (role) => {
      await setup(role);

      expect(api.getOverview).toHaveBeenCalledWith({
        withPolls: "true",
        page: 1,
        pageSize: 5,
      });
    },
  );

  it("does not leave out sessions with no poll for the speaker, who prepares a first poll there", async () => {
    await setup("speaker");

    expect(lastQuery()?.withPolls).toBeUndefined();
  });

  it("shows the figures the server added up, not figures worked out from this page", async () => {
    await setup();

    expect(screen.getByText("Votes collected")).toBeInTheDocument();
    // 832 is in the meta; the page's own sessions add up to a different number.
    expect(screen.getByText("832")).toBeInTheDocument();
    expect(screen.getByText("76%")).toBeInTheDocument();
  });

  it("points the Live now card at the session's Polls tab, with the open poll named", async () => {
    await setup();

    const strip = within(screen.getByRole("region", { name: "Live now" }));
    const link = strip.getByRole("link", { name: new RegExp(SCALING) });

    expect(link).toHaveAttribute(
      "href",
      `/organizer/events/${SUMMIT_ID}/sessions/${KEYNOTE_ID}?tab=polls`,
    );
    expect(within(link).getByText(RENDERING)).toBeInTheDocument();
    expect(within(link).getByText("View live results")).toBeInTheDocument();
    expect(
      within(link).getByText(/186 votes · 81% of the 231/),
    ).toBeInTheDocument();
  });

  it("shows a session as a row with its poll counts, and no poll, option or result", async () => {
    await setup("speaker");

    const row = card(summit.title).getByRole("link", {
      name: new RegExp(SCALING),
    });

    expect(within(row).getByText("5 polls")).toBeInTheDocument();
    expect(
      within(row).getByText("1 open · 2 closed · 2 draft"),
    ).toBeInTheDocument();
    expect(within(row).getByText("532")).toBeInTheDocument();
    const handsOn = card(summit.title).getByRole("link", {
      name: /Hands-on/,
    });
    expect(within(handsOn).getByText("No polls yet")).toBeInTheDocument();
    expect(within(handsOn).getByText("Create a poll")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Open poll|Close poll/ }),
    ).toBeNull();
  });

  it("explains an event whose sessions have no polls", async () => {
    api.getOverview.mockResolvedValue(
      overviewAnswer([{ ...summit, sessions: [summit.sessions[1]] }]),
    );
    renderWithQuery(<PollsOverview role="speaker" />);

    expect(
      await screen.findByText(/No polls in this event yet/),
    ).toBeInTheDocument();
  });
});

describe("PollsOverview: one component, three roles", () => {
  it("organizer: the organizer's figures, rows through the event, no organizer named or chosen", async () => {
    await setup("organizer");

    expect(screen.getByText("Average reach")).toBeInTheDocument();
    expect(screen.queryByLabelText("Organizer")).toBeNull();
    expect(screen.queryByText(KINETIC.name)).toBeNull();
    expect(organizersApi.list).not.toHaveBeenCalled();
  });

  it("speaker: the same figures, and rows lead to the speaker's own session page", async () => {
    await setup("speaker");

    expect(screen.getByText("Average reach")).toBeInTheDocument();
    expect(screen.queryByLabelText("Organizer")).toBeNull();
    expect(organizersApi.list).not.toHaveBeenCalled();
    expect(
      card(summit.title).getByRole("link", { name: new RegExp(SCALING) }),
    ).toHaveAttribute("href", `/speaker/sessions/${KEYNOTE_ID}?tab=polls`);
    expect(
      within(screen.getByRole("region", { name: "Live now" })).getByRole(
        "link",
        { name: new RegExp(SCALING) },
      ),
    ).toHaveAttribute("href", `/speaker/sessions/${KEYNOTE_ID}?tab=polls`);
  });

  it("admin: names the organizer on every event, and offers the organizers from their API", async () => {
    await setup("admin");

    expect(screen.getByText("Events using polls")).toBeInTheDocument();
    expect(card(summit.title).getByText(KINETIC.name)).toBeInTheDocument();
    expect(card(dataDay.title).getByText(ORBIT.name)).toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(screen.getByLabelText("Organizer"))
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["All organizers", KINETIC.name, ORBIT.name]),
    );
  });

  it("admin: asks the server for one organizer's events, and lets go of a chosen event", async () => {
    const user = await setup("admin");
    await user.selectOptions(screen.getByLabelText("Event"), DATA_ID);
    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ eventId: DATA_ID }),
    );
    await within(screen.getByLabelText("Organizer")).findByRole("option", {
      name: KINETIC.name,
    });

    await user.selectOptions(screen.getByLabelText("Organizer"), KINETIC.id);

    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ organizerId: KINETIC.id }),
    );
    expect(lastQuery()?.eventId).toBeUndefined();
  });

  it("organizer: never sends an organizer filter", async () => {
    const user = await setup("organizer");

    await user.click(screen.getByRole("tab", { name: /Live now/ }));

    await waitFor(() => expect(lastQuery()).toMatchObject({ status: "live" }));
    expect(lastQuery()?.organizerId).toBeUndefined();
  });
});

describe("PollsOverview: filters are asked of the server", () => {
  it("shows the server's count in each tab", async () => {
    await setup("admin");

    expect(screen.getByRole("tab", { name: /All sessions/ })).toHaveTextContent(
      "3",
    );
    expect(screen.getByRole("tab", { name: /Live now/ })).toHaveTextContent(
      "1",
    );
    expect(screen.getByRole("tab", { name: /Upcoming/ })).toHaveTextContent(
      "1",
    );
    // Two sessions have a closed poll (one live, one over): the tabs overlap on purpose.
    expect(screen.getByRole("tab", { name: /Closed/ })).toHaveTextContent("2");
    expect(screen.queryByRole("tab", { name: /Ended/ })).toBeNull();
  });

  it("asks for another status from its tab, with the skeleton and not the previous rows", async () => {
    const user = await setup();
    let reply: (value: ReturnType<typeof overviewAnswer>) => void = () =>
      undefined;
    api.getOverview.mockImplementationOnce(
      () => new Promise((resolve) => (reply = resolve)),
    );

    await user.click(screen.getByRole("tab", { name: /Closed/ }));

    expect(
      await screen.findByRole("status", { name: "Loading polls" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: summit.title })).toBeNull();
    expect(lastQuery()).toMatchObject({ status: "closed", page: 1 });
    // The counts stay while the new tab loads, so the tabs do not flicker.
    expect(screen.getByRole("tab", { name: /Closed/ })).toHaveTextContent("2");

    reply(overviewAnswer([dataDay]));
    expect(
      await screen.findByRole("region", { name: dataDay.title }),
    ).toBeInTheDocument();
  });

  it("offers the events the server listed, and asks for the chosen one", async () => {
    const user = await setup();

    expect(
      within(screen.getByLabelText("Event"))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["All events", dataDay.title, summit.title]);

    await user.selectOptions(screen.getByLabelText("Event"), SUMMIT_ID);

    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ eventId: SUMMIT_ID }),
    );
  });

  it("asks for the next five events with Show next, and keeps the first five on screen", async () => {
    api.getOverview
      .mockResolvedValueOnce(
        overviewAnswer([summit], { total: 7, page: 1, pageSize: 5 }),
      )
      .mockResolvedValueOnce(
        overviewAnswer([dataDay], { total: 7, page: 2, pageSize: 5 }),
      );
    const user = userEvent.setup();
    renderWithQuery(<PollsOverview role="organizer" />);
    await screen.findByRole("region", { name: summit.title });

    await user.click(
      screen.getByRole("button", { name: "Show next 5 events" }),
    );

    expect(
      await screen.findByRole("region", { name: dataDay.title }),
    ).toBeInTheDocument();
    expect(lastQuery()).toMatchObject({ page: 2 });
    expect(
      screen.getByRole("region", { name: summit.title }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Show next 5 events" }),
    ).toBeNull();
  });

  it("says so when nothing matches, and clears the filters", async () => {
    const user = await setup("speaker");
    api.getOverview.mockResolvedValue(overviewAnswer([], { total: 0 }));

    await user.click(screen.getByRole("tab", { name: /Upcoming/ }));
    expect(
      await screen.findByText("No sessions match these filters"),
    ).toBeInTheDocument();

    api.getOverview.mockResolvedValue(overviewAnswer([summit]));
    await user.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(
      await screen.findByRole("region", { name: summit.title }),
    ).toBeInTheDocument();
    expect(lastQuery()).toEqual({ page: 1, pageSize: 5 });
  });

  it("keeps leaving out sessions with no poll on the organizer's page after Clear filters", async () => {
    const user = await setup("organizer");
    api.getOverview.mockResolvedValue(overviewAnswer([], { total: 0 }));
    await user.click(screen.getByRole("tab", { name: /Upcoming/ }));
    await screen.findByText("No sessions match these filters");

    api.getOverview.mockResolvedValue(overviewAnswer([summit]));
    await user.click(screen.getByRole("button", { name: "Clear filters" }));

    await screen.findByRole("region", { name: summit.title });
    expect(lastQuery()).toEqual({ withPolls: "true", page: 1, pageSize: 5 });
  });
});

describe("PollsOverview: states", () => {
  it("says it could not load, and tries again on request", async () => {
    // A 403 is a final answer (the hook does not retry it), so the error shows at once.
    api.getOverview.mockRejectedValue(
      new ApiError(403, "FORBIDDEN", "Forbidden"),
    );
    const user = userEvent.setup();
    renderWithQuery(<PollsOverview role="organizer" />);

    expect(
      await screen.findByText("We could not load your polls"),
    ).toBeInTheDocument();
    api.getOverview.mockResolvedValue(overviewAnswer([summit]));
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("region", { name: summit.title }),
    ).toBeInTheDocument();
  });

  it("tells someone with nothing to list where to go", async () => {
    api.getOverview.mockResolvedValue(
      overviewAnswer([], {
        total: 0,
        counts: { all: 0, live: 0, upcoming: 0, closed: 0 },
      }),
    );
    renderWithQuery(
      <PollsOverview
        role="organizer"
        emptyAction={{ href: "/organizer/events", label: "Go to My events" }}
      />,
    );

    // For an organizer "nothing" means no poll anywhere (a session with none is never listed).
    expect(await screen.findByText("No polls yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to My events" }),
    ).toHaveAttribute("href", "/organizer/events");
  });
});
