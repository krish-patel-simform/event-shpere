/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { renderWithQuery } from "../../../../core/testing/query-client";
import { pollApiService } from "../../api/poll-api.service";
import type {
  MyPollEventGroupDto,
  MyPollsMeta,
} from "../../schemas/my-polls.schemas";
import type { PollDto } from "../../schemas/poll.schemas";
import { AttendeePollsPage } from "../AttendeePollsPage";

jest.mock("../../api/poll-api.service", () => ({
  pollApiService: { listMine: jest.fn() },
}));
const api = jest.mocked(pollApiService);

const QUESTION = "Which rendering strategy do you use most in production?";
const VOTED = "Have you used the App Router?";
const MISSED = "Which best describes your role?";

const poll = (id: string, question: string, over: Partial<PollDto> = {}) =>
  ({
    id,
    sessionId: "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12",
    question,
    type: "single_choice",
    status: "open",
    showResults: false,
    openedAt: "2026-12-04T04:40:00.000Z",
    closedAt: null,
    createdAt: "2026-12-04T04:00:00.000Z",
    options: [],
    myVote: [],
    results: null,
    ...over,
  }) satisfies PollDto;

const group = (
  n: number,
  polls: PollDto[],
  over: Partial<MyPollEventGroupDto["event"]> = {},
): MyPollEventGroupDto => ({
  event: {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    slug: `event-${n}`,
    title: `Event ${n}`,
    startAt: "2020-12-03T03:30:00.000Z",
    endAt: "2099-12-05T12:30:00.000Z",
    timezone: "Asia/Kolkata",
    venue: { name: "Convention Centre", city: "Pune" },
    ...over,
  },
  sessions: [
    {
      id: `10000000-0000-4000-8000-00000000000${n}`,
      title: `Session of event ${n}`,
      startAt: "2026-12-04T04:30:00.000Z",
      endAt: "2026-12-04T05:15:00.000Z",
      hallName: "Hall B",
      speakers: ["Ananya Rao"],
      roomSize: 231,
      polls,
    },
  ],
});

const meta = (over: Partial<MyPollsMeta> = {}): MyPollsMeta => ({
  page: 1,
  pageSize: 5,
  total: 1,
  totalSessions: 1,
  totalPolls: 3,
  ...over,
});

const closed = (id: string, question: string, over: Partial<PollDto> = {}) =>
  poll(id, question, {
    status: "closed",
    closedAt: "2026-12-04T05:00:00.000Z",
    ...over,
  });

beforeEach(() => {
  jest.resetAllMocks();
  api.listMine.mockResolvedValue({
    items: [
      group(1, [
        poll("poll-rendering", QUESTION),
        poll("poll-voted", VOTED, { myVote: ["opt"] }),
        closed("poll-missed", MISSED),
      ]),
    ],
    meta: meta(),
  });
});

async function setup() {
  const user = userEvent.setup();
  renderWithQuery(<AttendeePollsPage />);
  await screen.findByRole("heading", { name: "Event 1" });
  return user;
}

describe("AttendeePollsPage: reading the polls", () => {
  it("shows a skeleton while loading, then asks for the live polls, newest first, five events", async () => {
    renderWithQuery(<AttendeePollsPage />);

    expect(
      screen.getByRole("status", { name: "Loading polls" }),
    ).toBeInTheDocument();
    await screen.findByRole("heading", { name: "Event 1" });

    expect(api.listMine).toHaveBeenCalledWith({
      status: "open",
      order: "newest",
      page: 1,
      pageSize: 5,
    });
    expect(screen.getByText("Live")).toBeInTheDocument();
  });

  it("announces the open poll and groups polls by event and session", async () => {
    await setup();

    expect(
      screen.getByText("A poll is open for your vote"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Session of event 1" }),
    ).toBeInTheDocument();
    // Dates, venue and place in the event's own zone and words.
    expect(
      screen.getByText(/Thu 3 Dec 2020 – Sat 5 Dec 2099/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Convention Centre, Pune/)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Fri 4 Dec · 10:00 – 10:45 IST · Hall B · Ananya Rao · You booked this session/,
      ),
    ).toBeInTheDocument();
  });

  it("lists each poll as one row that opens its own page", async () => {
    await setup();

    const row = screen.getByRole("link", { name: new RegExp(QUESTION) });

    expect(row).toHaveAttribute("href", "/live-polls/poll-rendering");
    expect(within(row).getByText("To vote")).toBeInTheDocument();
    expect(within(row).getByText("Vote")).toBeInTheDocument();
  });

  it("says where the person stands on each poll", async () => {
    await setup();

    const voted = screen.getByRole("link", { name: new RegExp(VOTED) });
    const missed = screen.getByRole("link", { name: new RegExp(MISSED) });

    expect(within(voted).getByText("You voted")).toBeInTheDocument();
    expect(within(missed).getByText("You didn’t vote")).toBeInTheDocument();
  });

  it("shows no options, answer box or results in the list", async () => {
    await setup();

    expect(screen.queryByRole("button", { name: "Submit vote" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove my vote" })).toBeNull();
    expect(screen.queryByText("Your vote")).toBeNull();
  });

  it("shows the count of polls on the selected tab", async () => {
    await setup();

    expect(
      screen.getByRole("tab", { name: /Live now/, selected: true }),
    ).toHaveTextContent("3");
  });

  it("labels the event filter the API has no parameter for as Static and keeps it off", async () => {
    await setup();

    expect(screen.getByRole("combobox", { name: "Event" })).toBeDisabled();
    expect(screen.getByText("Static")).toBeInTheDocument();
  });
});

describe("AttendeePollsPage: status and order", () => {
  it("asks for the closed polls from the Closed tab, with the skeleton and not the live rows", async () => {
    const user = await setup();
    let answer: (
      value: Awaited<ReturnType<typeof api.listMine>>,
    ) => void = () => undefined;
    api.listMine.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    );

    await user.click(screen.getByRole("tab", { name: /Closed/ }));

    expect(
      await screen.findByRole("status", { name: "Loading polls" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Event 1")).toBeNull();
    expect(api.listMine).toHaveBeenLastCalledWith({
      status: "closed",
      order: "newest",
      page: 1,
      pageSize: 5,
    });

    answer({
      items: [group(2, [closed("poll-old", "An old question")])],
      meta: meta({ totalPolls: 1 }),
    });
    expect(
      await screen.findByRole("heading", { name: "Event 2" }),
    ).toBeInTheDocument();
    // The green banner is only for polls still open.
    expect(screen.queryByText("A poll is open for your vote")).toBeNull();
  });

  it("asks for the oldest opened first when the sort changes", async () => {
    const user = await setup();

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Sort" }),
      "oldest",
    );

    await screen.findByRole("heading", { name: "Event 1" });
    expect(api.listMine).toHaveBeenLastCalledWith({
      status: "open",
      order: "oldest",
      page: 1,
      pageSize: 5,
    });
  });
});

describe("AttendeePollsPage: Show next 5 events", () => {
  it("adds the next five events under the first ones, and stops when there are no more", async () => {
    api.listMine.mockResolvedValueOnce({
      items: [group(1, [poll("p1", QUESTION)])],
      // Seven events in all: a page holds five, so a second page exists.
      meta: meta({ total: 7 }),
    });
    const user = await setup();
    expect(screen.getByText("Showing 1 of 7 events")).toBeInTheDocument();
    api.listMine.mockResolvedValueOnce({
      items: [group(2, [poll("p2", "Second event question")])],
      meta: meta({ page: 2, total: 7 }),
    });

    await user.click(
      screen.getByRole("button", { name: "Show next 5 events" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Event 2" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Event 1" }),
    ).toBeInTheDocument();
    expect(api.listMine).toHaveBeenLastCalledWith({
      status: "open",
      order: "newest",
      page: 2,
      pageSize: 5,
    });
    expect(screen.getByText("Showing 2 of 7 events")).toBeInTheDocument();
    // Page 2 covers events 6 to 10: all seven are accounted for, so there is no page 3.
    expect(
      screen.queryByRole("button", { name: "Show next 5 events" }),
    ).toBeNull();
  });

  it("offers no next page when everything fits in the first", async () => {
    await setup();

    expect(
      screen.queryByRole("button", { name: "Show next 5 events" }),
    ).toBeNull();
    expect(screen.getByText("Showing 1 of 1 event")).toBeInTheDocument();
  });

  it("keeps the events it has and says so when the next page fails", async () => {
    api.listMine.mockResolvedValueOnce({
      items: [group(1, [poll("p1", QUESTION)])],
      meta: meta({ total: 7 }),
    });
    const user = await setup();
    // Every try fails (a 500 is retried twice before it counts as an error).
    api.listMine.mockRejectedValue(new ApiError(500, "SERVER", "Boom"));

    await user.click(
      screen.getByRole("button", { name: "Show next 5 events" }),
    );

    expect(
      await screen.findByText(
        "We couldn't load more polls",
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Event 1" }),
    ).toBeInTheDocument();
  });
});

describe("AttendeePollsPage: states", () => {
  it("says there are no live polls, and no closed ones on the other tab", async () => {
    const user = userEvent.setup();
    api.listMine.mockResolvedValue({
      items: [],
      meta: meta({ total: 0, totalSessions: 0, totalPolls: 0 }),
    });
    renderWithQuery(<AttendeePollsPage />);

    expect(
      await screen.findByText("No live polls right now"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Closed/ }));

    expect(await screen.findByText("No closed polls yet")).toBeInTheDocument();
  });

  it("says it could not load, in words, and tries again on request", async () => {
    const user = userEvent.setup();
    api.listMine
      .mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "No"))
      .mockResolvedValue({
        items: [group(1, [poll("p1", QUESTION)])],
        meta: meta(),
      });
    renderWithQuery(<AttendeePollsPage />);

    expect(
      await screen.findByText("We couldn't load your polls"),
    ).toBeInTheDocument();
    // A 403 is final: asked once, not retried.
    expect(api.listMine).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("heading", { name: "Event 1" }),
    ).toBeInTheDocument();
  });
});
