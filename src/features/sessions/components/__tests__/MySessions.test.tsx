/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { renderWithClient } from "../../__fixtures__/render";
import { sessionApiService } from "../../api/session-api.service";
import { sessionHref } from "../../routes";
import type {
  MySessionDto,
  MySessionsMeta,
} from "../../schemas/my-sessions.schemas";
import { MySessions } from "../MySessions";
import { SessionListSkeleton } from "../SessionListSkeleton";

jest.mock("../../api/session-api.service", () => ({
  sessionApiService: { listMine: jest.fn() },
}));
const api = jest.mocked(sessionApiService);

const SUMMIT = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01";
const MEETUP = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e02";

const session = (
  n: number,
  title: string,
  over: Partial<MySessionDto> = {},
): MySessionDto => ({
  id: `8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f0${n}`,
  title,
  type: "talk",
  mode: "in_person",
  status: "scheduled",
  startAt: "2099-12-04T04:30:00.000Z",
  endAt: "2099-12-04T05:15:00.000Z",
  updatedAt: "2026-12-01T08:00:00.000Z",
  price: 0,
  hallName: "Hall B",
  registrations: { registered: 95, capacity: 100 },
  event: {
    id: SUMMIT,
    slug: "summit",
    title: "Summit 2026",
    timezone: "Asia/Kolkata",
    status: "published",
  },
  ...over,
});

const scaling = session(1, "Scaling Next.js Applications");
const workshop = session(2, "Zod in anger", {
  type: "workshop",
  registrations: { registered: 20, capacity: 100 },
  event: {
    id: MEETUP,
    slug: "meetup",
    title: "Meetup",
    timezone: "UTC",
    status: "published",
  },
});
const draft = session(3, "Sentry for frontends", {
  status: "draft",
  startAt: null,
  endAt: null,
  hallName: null,
  registrations: { registered: 0, capacity: null },
});
const finished = session(4, "Redux Toolkit patterns", {
  startAt: "2020-06-14T09:30:00.000Z",
  endAt: "2020-06-14T10:15:00.000Z",
});

const counts = { all: 4, scheduled: 2, draft: 1, cancelled: 0, past: 1 };
const events = [
  { id: MEETUP, title: "Meetup" },
  { id: SUMMIT, title: "Summit 2026" },
];
const meta = (over: Partial<MySessionsMeta> = {}): MySessionsMeta => ({
  page: 1,
  pageSize: 10,
  total: 4,
  counts,
  events,
  ...over,
});
const answer = (items: MySessionDto[], over: Partial<MySessionsMeta> = {}) => ({
  items,
  meta: meta({ total: items.length, ...over }),
});

/** The titles in the table, in order. */
function rowTitles() {
  return screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("link")[0].textContent);
}

/** The query the last request asked for. */
const lastQuery = () => api.listMine.mock.calls.at(-1)?.[0];

beforeEach(() => {
  jest.resetAllMocks();
  api.listMine.mockResolvedValue(
    answer([scaling, workshop, draft, finished], { total: 4 }),
  );
});

async function setup() {
  const user = userEvent.setup();
  renderWithClient(<MySessions />);
  await screen.findByRole("table");
  return user;
}

describe("MySessions: reading the sessions", () => {
  it("shows the heading, no way to create a session, and a skeleton until the sessions are in", async () => {
    renderWithClient(<MySessions />);

    expect(
      screen.getByRole("heading", { name: "My sessions", level: 1 }),
    ).toBeInTheDocument();
    // An organizer assigns speakers to sessions: a speaker has nothing to create here.
    expect(screen.queryByRole("link", { name: /Submit a session/ })).toBeNull();
    expect(
      screen.getByRole("status", { name: "Loading sessions" }),
    ).toBeInTheDocument();
    await screen.findByRole("table");
    expect(screen.queryByText("Sample data")).toBeNull();
  });

  it("asks for every session, soonest first, ten to a page, by default", async () => {
    await setup();

    expect(api.listMine).toHaveBeenCalledWith({
      status: "all",
      sort: "date",
      page: 1,
      pageSize: 10,
    });
  });

  it("lists the sessions in the order the server gave", async () => {
    await setup();

    expect(rowTitles()).toEqual([
      scaling.title,
      workshop.title,
      draft.title,
      finished.title,
    ]);
  });

  it("links every title to the session page", async () => {
    await setup();

    expect(screen.getByRole("link", { name: scaling.title })).toHaveAttribute(
      "href",
      sessionHref(scaling.id),
    );
  });

  it("shows each tab with the server's count", async () => {
    await setup();

    const tabs = within(
      screen.getByRole("tablist", { name: "Filter sessions by status" }),
    );
    expect(tabs.getByRole("tab", { name: "All 4" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(tabs.getByRole("tab", { name: "Scheduled 2" })).toBeInTheDocument();
    expect(tabs.getByRole("tab", { name: "Drafts 1" })).toBeInTheDocument();
    expect(tabs.getByRole("tab", { name: "Cancelled 0" })).toBeInTheDocument();
    expect(tabs.getByRole("tab", { name: "Past 1" })).toBeInTheDocument();
  });

  it("shows when and where in the event's own zone, and a status badge on every row", async () => {
    await setup();

    const row = screen.getByRole("row", { name: new RegExp(scaling.title) });
    expect(within(row).getByText("Summit 2026")).toBeInTheDocument();
    expect(within(row).getByText("10:00 – 10:45 IST")).toBeInTheDocument();
    expect(within(row).getByText("Hall B")).toBeInTheDocument();
    expect(within(row).getByText("Scheduled")).toBeInTheDocument();

    const draftRow = screen.getByRole("row", {
      name: new RegExp(draft.title),
    });
    expect(within(draftRow).getByText("Draft")).toBeInTheDocument();
    expect(within(draftRow).getByText("Not yet scheduled")).toBeInTheDocument();
    expect(
      within(draftRow).getByText(/Last edited 1 Dec 2026/),
    ).toBeInTheDocument();
  });

  it("calls a scheduled session that is over Completed", async () => {
    await setup();

    const row = screen.getByRole("row", { name: new RegExp(finished.title) });

    expect(within(row).getByText("Completed")).toBeInTheDocument();
  });

  it("shows seats with a progress bar and warns in words when almost full, and no bar without a hall", async () => {
    await setup();

    const full = screen.getByRole("row", { name: new RegExp(scaling.title) });
    expect(within(full).getByText(/95 \/ 100/)).toBeInTheDocument();
    expect(within(full).getByText(/Almost full/)).toBeInTheDocument();
    expect(within(full).getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "95",
    );

    const quiet = screen.getByRole("row", { name: new RegExp(workshop.title) });
    expect(within(quiet).queryByText(/Almost full/)).toBeNull();

    const online = screen.getByRole("row", { name: new RegExp(draft.title) });
    expect(within(online).getByText("0 booked")).toBeInTheDocument();
    expect(within(online).queryByRole("progressbar")).toBeNull();
  });
});

describe("MySessions: tabs, filters, sort and paging are asked of the server", () => {
  it("asks for another status from its tab, with the skeleton and not the previous rows", async () => {
    const user = await setup();
    let reply: (value: ReturnType<typeof answer>) => void = () => undefined;
    api.listMine.mockImplementationOnce(
      () => new Promise((resolve) => (reply = resolve)),
    );

    await user.click(screen.getByRole("tab", { name: /^Past/ }));

    expect(
      await screen.findByRole("status", { name: "Loading sessions" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(scaling.title)).toBeNull();
    expect(lastQuery()).toMatchObject({ status: "past", page: 1 });
    // The counts stay while the new tab loads, so the tabs do not flicker.
    expect(
      screen.getByRole("tab", { name: "Scheduled 2" }),
    ).toBeInTheDocument();

    reply(answer([finished]));
    expect(await screen.findByText(finished.title)).toBeInTheDocument();
    expect(rowTitles()).toEqual([finished.title]);
  });

  it("moves between tabs with the arrow keys", async () => {
    const user = await setup();
    screen.getByRole("tab", { name: /^All/ }).focus();

    await user.keyboard("{ArrowRight}");

    expect(screen.getByRole("tab", { name: /^Scheduled/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(lastQuery()).toMatchObject({ status: "scheduled" });
  });

  it("searches by title once the person stops typing, asking for the settled text only", async () => {
    const user = await setup();
    const calls = api.listMine.mock.calls.length;

    await user.type(
      screen.getByRole("searchbox", { name: "Search sessions" }),
      "zod",
    );
    // The request waits for the typing to settle (300 ms), then goes out once.
    await waitFor(() => expect(lastQuery()).toMatchObject({ search: "zod" }));
    await screen.findByRole("table");

    // One request for "zod", not one per letter.
    expect(
      api.listMine.mock.calls.slice(calls).map(([query]) => query?.search),
    ).toEqual(["zod"]);
  });

  it("filters by event, using the events the server listed, and by format", async () => {
    const user = await setup();
    const event = screen.getByRole("combobox", { name: "Event" });
    expect(
      within(event)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["All events", "Meetup", "Summit 2026"]);

    await user.selectOptions(event, MEETUP);
    await screen.findByRole("table");
    expect(lastQuery()).toMatchObject({ eventId: MEETUP, page: 1 });

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Format" }),
      "workshop",
    );
    await screen.findByRole("table");
    expect(lastQuery()).toMatchObject({ eventId: MEETUP, type: "workshop" });
  });

  it("offers the database's formats only, not Lightning", async () => {
    await setup();

    expect(
      within(screen.getByRole("combobox", { name: "Format" }))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["All formats", "Talk", "Workshop", "Panel", "Keynote"]);
  });

  it("sorts by registrations", async () => {
    const user = await setup();

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Sort" }),
      "registrations",
    );
    await screen.findByRole("table");

    expect(lastQuery()).toMatchObject({ sort: "registrations", page: 1 });
  });

  it("pages the list, and starts again from page 1 after a new tab", async () => {
    api.listMine.mockResolvedValue(
      answer([scaling, workshop], { total: 12, page: 1 }),
    );
    const user = await setup();
    expect(screen.getByText(/Showing 1–2 of 12/)).toBeInTheDocument();
    api.listMine.mockResolvedValue(
      answer([draft, finished], { total: 12, page: 2 }),
    );

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText(draft.title)).toBeInTheDocument();
    expect(lastQuery()).toMatchObject({ page: 2, pageSize: 10 });

    await user.click(screen.getByRole("tab", { name: /^Past/ }));
    await screen.findByRole("table");
    expect(lastQuery()).toMatchObject({ status: "past", page: 1 });
  });
});

describe("MySessions: empty and failed states", () => {
  it("says nothing matches and offers to clear the filters", async () => {
    const user = await setup();
    api.listMine.mockResolvedValue(answer([], { total: 0 }));

    await user.click(screen.getByRole("tab", { name: /^Past/ }));

    expect(
      await screen.findByText("No sessions match your filters."),
    ).toBeInTheDocument();
    api.listMine.mockResolvedValue(answer([scaling]));

    await user.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(await screen.findByText(scaling.title)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^All/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(lastQuery()).toMatchObject({ status: "all" });
  });

  it("shows an empty state with a link to submit when there are no sessions at all", async () => {
    api.listMine.mockResolvedValue(
      answer([], {
        total: 0,
        counts: { all: 0, scheduled: 0, draft: 0, cancelled: 0, past: 0 },
        events: [],
      }),
    );
    renderWithClient(<MySessions />);

    expect(
      await screen.findByText("You have no sessions yet."),
    ).toBeInTheDocument();
    // A speaker does not create sessions: an organizer adds them to one.
    expect(
      screen.getByText(/An organizer adds you to a session/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Submit/ })).toBeNull();
  });

  it("says it could not load, in words, and tries again on request", async () => {
    const user = userEvent.setup();
    api.listMine
      .mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "No access"))
      .mockResolvedValue(answer([scaling]));
    renderWithClient(<MySessions />);

    expect(
      await screen.findByText("We couldn't load your sessions"),
    ).toBeInTheDocument();
    expect(screen.getByText("No access")).toBeInTheDocument();
    // A 403 is final: asked once, not retried.
    expect(api.listMine).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(scaling.title)).toBeInTheDocument();
  });
});

describe("SessionListSkeleton", () => {
  it("is announced as loading", () => {
    render(<SessionListSkeleton />);
    expect(
      screen.getByRole("status", { name: "Loading sessions" }),
    ).toBeInTheDocument();
  });
});
