/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import {
  eventApiService,
  eventHref,
  type ManagedEvent,
} from "@/src/features/events";
import {
  organizerApiService,
  type OrganizerListItemDto,
} from "@/src/features/organizer";
import { renderWithClient } from "../../__fixtures__/render";
import { sessionApiService } from "../../api/session-api.service";
import { eventSessionHref } from "../../routes";
import type {
  AdminSessionDto,
  AdminSessionsMeta,
} from "../../schemas/admin-sessions.schemas";
import { ManageSessions } from "../ManageSessions";

jest.mock("../../api/session-api.service", () => ({
  sessionApiService: { listAll: jest.fn() },
}));
// The Event and Organizer choices come from these two existing APIs.
jest.mock("../../../events/api/event-api.service", () => ({
  eventApiService: { listMine: jest.fn() },
}));
jest.mock("../../../organizer/api/organizer-api.service", () => ({
  organizerApiService: { list: jest.fn() },
}));
const api = jest.mocked(sessionApiService);
const eventsApi = jest.mocked(eventApiService);
const organizersApi = jest.mocked(organizerApiService);

const SUMMIT = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01";
const MEETUP = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e02";
const KINETIC = "9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c01";
const CLOUDNINE = "9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c02";

const session = (
  n: number,
  title: string,
  over: Partial<AdminSessionDto> = {},
): AdminSessionDto => ({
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
  organizer: { id: KINETIC, name: "Kinetic Events" },
  ...over,
});

const scaling = session(1, "Scaling Next.js Applications");
const workshop = session(2, "Cloud Native Basics", {
  type: "workshop",
  registrations: { registered: 20, capacity: 100 },
  event: {
    id: MEETUP,
    slug: "meetup",
    title: "Cloud Native Meetup",
    timezone: "UTC",
    status: "published",
  },
  organizer: { id: CLOUDNINE, name: "Cloudnine Meetups" },
});
const online = session(3, "Design Tokens at Scale", {
  mode: "online",
  hallName: null,
  registrations: { registered: 96, capacity: null },
});
const draft = session(4, "Observability for Frontend Teams", {
  status: "draft",
  startAt: null,
  endAt: null,
  hallName: null,
  registrations: { registered: 0, capacity: null },
});
const cancelled = session(5, "Micro-frontends in Practice", {
  status: "cancelled",
});
const finished = session(6, "Redux Toolkit patterns", {
  startAt: "2020-06-14T09:30:00.000Z",
  endAt: "2020-06-14T10:15:00.000Z",
});

const counts = { all: 6, scheduled: 3, draft: 1, cancelled: 1, past: 1 };
const answer = (
  items: AdminSessionDto[],
  over: Partial<AdminSessionsMeta> = {},
) => ({
  items,
  meta: {
    page: 1,
    pageSize: 10,
    total: items.length,
    counts,
    ...over,
  },
});

// What the two option APIs answer: only the fields the selects read (the rest of a row is cast).
const optionsMeta = (total: number) => ({ page: 1, pageSize: 50, total });
const eventsAnswer = () => ({
  // Not in name order: the page sorts the choices.
  items: [
    { id: SUMMIT, title: "Summit 2026" },
    { id: MEETUP, title: "Cloud Native Meetup" },
  ] as ManagedEvent[],
  meta: optionsMeta(2),
});
const organizersAnswer = () => ({
  items: [
    { id: KINETIC, organizationName: "Kinetic Events" },
    { id: CLOUDNINE, organizationName: "Cloudnine Meetups" },
  ] as OrganizerListItemDto[],
  meta: optionsMeta(2),
});

/** The query the last request asked for. */
const lastQuery = () => api.listAll.mock.calls.at(-1)?.[0];

beforeEach(() => {
  jest.resetAllMocks();
  api.listAll.mockResolvedValue(
    answer([scaling, workshop, online, draft, cancelled, finished]),
  );
  eventsApi.listMine.mockResolvedValue(eventsAnswer());
  organizersApi.list.mockResolvedValue(organizersAnswer());
});

async function setup() {
  const user = userEvent.setup();
  renderWithClient(<ManageSessions />);
  await screen.findByRole("table");
  return user;
}

describe("ManageSessions: reading every session", () => {
  it("shows the heading and a skeleton until the sessions are in, and no sample data", async () => {
    renderWithClient(<ManageSessions />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Manage sessions" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading sessions" }),
    ).toBeInTheDocument();
    await screen.findByRole("table");
    expect(screen.queryByText("Sample data")).toBeNull();
  });

  it("asks for every session, ten to a page, by default", async () => {
    await setup();

    expect(api.listAll).toHaveBeenCalledWith({
      status: "all",
      page: 1,
      pageSize: 10,
    });
  });

  it("shows each tab with the server's count", async () => {
    await setup();

    const tabs = within(
      screen.getByRole("tablist", { name: "Filter sessions by status" }),
    );
    expect(tabs.getByRole("tab", { name: "All 6" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(tabs.getByRole("tab", { name: "Scheduled 3" })).toBeInTheDocument();
    expect(tabs.getByRole("tab", { name: "Drafts 1" })).toBeInTheDocument();
    expect(tabs.getByRole("tab", { name: "Cancelled 1" })).toBeInTheDocument();
    expect(tabs.getByRole("tab", { name: "Past 1" })).toBeInTheDocument();
  });

  it("shows the event, the organizer, where, when and the status of a row", async () => {
    await setup();

    const row = screen.getByRole("row", { name: new RegExp(scaling.title) });
    expect(within(row).getByText("Summit 2026")).toBeInTheDocument();
    expect(within(row).getByText("Kinetic Events")).toBeInTheDocument();
    expect(within(row).getByText("Hall B")).toBeInTheDocument();
    expect(within(row).getByText("10:00 – 10:45 IST")).toBeInTheDocument();
    expect(within(row).getByText(/95 \/ 100/)).toBeInTheDocument();
    expect(within(row).getByText("Scheduled")).toBeInTheDocument();
  });

  it("shows an online session as Online, a draft as not scheduled, and no seats for a draft or cancelled one", async () => {
    await setup();

    const onlineRow = screen.getByRole("row", {
      name: new RegExp(online.title),
    });
    expect(within(onlineRow).getByText("Online")).toBeInTheDocument();
    expect(within(onlineRow).getByText("96 booked")).toBeInTheDocument();

    const draftRow = screen.getByRole("row", {
      name: new RegExp(draft.title),
    });
    expect(within(draftRow).getByText("Draft")).toBeInTheDocument();
    expect(within(draftRow).getByText("Not yet scheduled")).toBeInTheDocument();
    expect(within(draftRow).queryByRole("progressbar")).toBeNull();

    const cancelledRow = screen.getByRole("row", {
      name: new RegExp(cancelled.title),
    });
    expect(within(cancelledRow).getByText("Cancelled")).toBeInTheDocument();
    expect(within(cancelledRow).queryByRole("progressbar")).toBeNull();
  });

  it("calls a scheduled session that is over Completed", async () => {
    await setup();

    const row = screen.getByRole("row", { name: new RegExp(finished.title) });

    expect(within(row).getByText("Completed")).toBeInTheDocument();
  });

  it("keeps Export CSV switched off and marked Static (it has no API yet)", async () => {
    await setup();

    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    expect(screen.getByText("Static")).toBeInTheDocument();
  });
});

describe("ManageSessions: read-only, a row opens the session's own page", () => {
  it("links the title and the View button to the session page under its event", async () => {
    await setup();
    const row = screen.getByRole("row", { name: new RegExp(workshop.title) });
    const page = eventSessionHref(MEETUP, workshop.id);

    expect(
      within(row).getByRole("link", { name: workshop.title }),
    ).toHaveAttribute("href", page);
    expect(
      within(row).getByRole("link", { name: `View session ${workshop.title}` }),
    ).toHaveAttribute("href", page);
  });

  it("links the event name to the event", async () => {
    await setup();
    const row = screen.getByRole("row", { name: new RegExp(workshop.title) });

    expect(
      within(row).getByRole("link", { name: "Cloud Native Meetup" }),
    ).toHaveAttribute("href", eventHref(MEETUP));
  });

  it("offers nothing that changes a session: no edit, cancel or assign", async () => {
    await setup();

    expect(
      screen.queryByRole("button", { name: /edit|cancel session|assign/i }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: /edit session|assign speakers/i }),
    ).toBeNull();
  });
});

describe("ManageSessions: tabs, filters and paging are asked of the server", () => {
  it("asks for another status from its tab, with the skeleton and not the previous rows", async () => {
    const user = await setup();
    let reply: (value: ReturnType<typeof answer>) => void = () => undefined;
    api.listAll.mockImplementationOnce(
      () => new Promise((resolve) => (reply = resolve)),
    );

    await user.click(screen.getByRole("tab", { name: /^Cancelled/ }));

    expect(
      await screen.findByRole("status", { name: "Loading sessions" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(scaling.title)).toBeNull();
    expect(lastQuery()).toMatchObject({ status: "cancelled", page: 1 });
    // The counts stay while the new tab loads, so the tabs do not flicker.
    expect(
      screen.getByRole("tab", { name: "Scheduled 3" }),
    ).toBeInTheDocument();

    reply(answer([cancelled]));
    expect(await screen.findByText(cancelled.title)).toBeInTheDocument();
  });

  it("asks for the sessions, the events and the organizers all at once, before any answer is in", () => {
    const never = new Promise<never>(() => undefined);
    api.listAll.mockReturnValue(never);
    eventsApi.listMine.mockReturnValue(never);
    organizersApi.list.mockReturnValue(never);

    renderWithClient(<ManageSessions />);

    expect(api.listAll).toHaveBeenCalledTimes(1);
    expect(eventsApi.listMine).toHaveBeenCalledTimes(1);
    expect(organizersApi.list).toHaveBeenCalledTimes(1);
  });

  it("offers the events and organizers from their own APIs, sorted by name", async () => {
    await setup();

    const eventNames = within(screen.getByLabelText("Event"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(eventNames).toEqual([
      "All events",
      "Cloud Native Meetup",
      "Summit 2026",
    ]);
    const organizerNames = within(screen.getByLabelText("Organizer"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(organizerNames).toEqual([
      "Any organizer",
      "Cloudnine Meetups",
      "Kinetic Events",
    ]);
  });

  it("still lists the sessions when the choices cannot be loaded, and Try again asks for them again", async () => {
    eventsApi.listMine.mockRejectedValue(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
    );
    const user = userEvent.setup();
    renderWithClient(<ManageSessions />);

    expect(await screen.findByText(scaling.title)).toBeInTheDocument();
    expect(
      await screen.findByText(
        /The event and organizer filters could not be loaded/,
      ),
    ).toBeInTheDocument();

    eventsApi.listMine.mockResolvedValue(eventsAnswer());
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() =>
      expect(
        within(screen.getByLabelText("Event")).getByRole("option", {
          name: "Summit 2026",
        }),
      ).toBeInTheDocument(),
    );
  });

  it("asks for the chosen event and organizer", async () => {
    const user = await setup();
    await within(screen.getByLabelText("Event")).findByRole("option", {
      name: "Cloud Native Meetup",
    });

    await user.selectOptions(screen.getByLabelText("Event"), MEETUP);
    await waitFor(() => expect(lastQuery()).toMatchObject({ eventId: MEETUP }));

    await user.selectOptions(screen.getByLabelText("Organizer"), CLOUDNINE);
    await waitFor(() =>
      expect(lastQuery()).toMatchObject({
        eventId: MEETUP,
        organizerId: CLOUDNINE,
      }),
    );
  });

  it("asks for a format and a type", async () => {
    const user = await setup();

    await user.selectOptions(screen.getByLabelText("Format"), "online");
    await user.selectOptions(screen.getByLabelText("Type"), "workshop");

    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ mode: "online", type: "workshop" }),
    );
  });

  it("asks for the search text once the user stops typing, trimmed", async () => {
    const user = await setup();

    await user.type(
      screen.getByRole("searchbox", { name: "Search sessions by title" }),
      " next ",
    );

    await waitFor(() => expect(lastQuery()).toMatchObject({ search: "next" }));
  });

  it("goes back to page 1 when a filter changes", async () => {
    api.listAll.mockResolvedValue(
      answer([scaling], { total: 25, page: 1, pageSize: 10 }),
    );
    const user = await setup();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ page: 2 }));

    await user.selectOptions(screen.getByLabelText("Format"), "online");

    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ mode: "online", page: 1 }),
    );
  });

  it("says nothing matches, and Clear filters starts again, when a filter finds nothing", async () => {
    const user = await setup();
    api.listAll.mockResolvedValue(answer([], { total: 0 }));

    await user.selectOptions(screen.getByLabelText("Type"), "panel");

    expect(
      await screen.findByText("No sessions match your filters."),
    ).toBeInTheDocument();
    api.listAll.mockResolvedValue(answer([scaling]));
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() =>
      expect(lastQuery()).toEqual({ status: "all", page: 1, pageSize: 10 }),
    );
  });

  it("says there are no sessions yet when nothing is filtered and the list is empty", async () => {
    api.listAll.mockResolvedValue(
      answer([], {
        total: 0,
        counts: { all: 0, scheduled: 0, draft: 0, cancelled: 0, past: 0 },
      }),
    );
    renderWithClient(<ManageSessions />);

    expect(
      await screen.findByText("No sessions have been created yet."),
    ).toBeInTheDocument();
  });
});

describe("ManageSessions: when the sessions cannot be loaded", () => {
  it("shows the error with Try again, which asks again", async () => {
    api.listAll.mockRejectedValue(
      new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
    );
    const user = userEvent.setup();
    renderWithClient(<ManageSessions />);

    expect(
      await screen.findByText("We couldn't load the sessions"),
    ).toBeInTheDocument();
    api.listAll.mockResolvedValue(answer([scaling]));
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(scaling.title)).toBeInTheDocument();
  });
});
