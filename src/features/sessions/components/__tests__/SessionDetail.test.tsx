/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { renderWithClient } from "../../__fixtures__/render";
import { sessionApiService } from "../../api/session-api.service";
import { SESSION_ROUTES } from "../../routes";
import type { MySessionDetailDto } from "../../schemas/my-sessions.schemas";
import { SessionDetail } from "../SessionDetail";
import { SessionDetailSkeleton } from "../SessionDetailSkeleton";

jest.mock("../../api/session-api.service", () => ({
  sessionApiService: { getMine: jest.fn() },
}));
const api = jest.mocked(sessionApiService);

// The Polls tab has its own tests (and needs the polls API): a stand-in shows what this page hands
// it, which is all this page is responsible for.
jest.mock("../../../polls", () => ({
  SessionPollsPanel: ({
    context,
  }: {
    context: {
      sessionId: string;
      sessionTitle: string;
      timeZone: string;
      cancelled?: boolean;
      eventDraft?: boolean;
      sessionDraft?: boolean;
      live?: boolean;
      roomSize?: number;
    };
  }) => (
    <p>
      Polls panel · {context.sessionId} · {context.sessionTitle} ·{" "}
      {context.timeZone} · room {String(context.roomSize)}
      {context.cancelled ? " · cancelled" : ""}
      {context.eventDraft ? " · event draft" : ""}
      {context.sessionDraft ? " · session draft" : ""}
      {context.live ? " · live" : ""}
    </p>
  ),
}));

const SESSION_ID = "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12";

/** A scheduled in-person talk, far in the future, in Hall B of an Indian event. */
const upcoming: MySessionDetailDto = {
  id: SESSION_ID,
  title: "Scaling Next.js Applications",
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
    id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
    slug: "summit",
    title: "Product Engineering Summit 2099",
    timezone: "Asia/Kolkata",
    status: "published",
  },
  onlineUrl: null,
  speakers: [
    { name: "Ananya Rao", role: "speaker", isYou: true },
    { name: "Vikram Mehta", role: "moderator", isYou: false },
  ],
  attended: null,
  registrationTrend: [
    { date: "2099-12-02", count: 10 },
    { date: "2099-12-03", count: 20 },
    { date: "2099-12-04", count: 5 },
  ],
};

const show = (session: MySessionDetailDto = upcoming) => {
  api.getMine.mockResolvedValue(session);
  renderWithClient(<SessionDetail sessionId={SESSION_ID} />);
};

/** A card, found by its heading. */
const card = (name: string) => within(screen.getByRole("region", { name }));

beforeEach(() => jest.resetAllMocks());

describe("SessionDetail: reading the session", () => {
  it("shows the skeleton until the session is in, asking for it by id", async () => {
    show();

    expect(
      screen.getByRole("status", { name: "Loading session" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 1, name: upcoming.title }),
    ).toBeInTheDocument();
    expect(api.getMine).toHaveBeenCalledWith(SESSION_ID);
    expect(screen.queryByText("Sample data")).toBeNull();
  });

  it("shows the title, the status, the format with its length, the mode and the event", async () => {
    show();
    await screen.findByRole("heading", { level: 1 });

    expect(screen.getByText("Scheduled")).toBeInTheDocument();
    expect(screen.getByText("Talk · 45 min")).toBeInTheDocument();
    // Once as a badge, once as the Format line under Room & logistics.
    expect(screen.getAllByText("In person")).toHaveLength(2);
    expect(
      screen.getByText("Product Engineering Summit 2099"),
    ).toBeInTheDocument();
  });

  it("shows when and where, in the event's own zone", async () => {
    show();
    await screen.findByRole("heading", { level: 1 });

    expect(screen.getByText(/Fri 4 Dec 2099/)).toBeInTheDocument();
    expect(screen.getByText("10:00 – 10:45 IST")).toBeInTheDocument();
    // Once in the header, once under Room & logistics.
    expect(screen.getAllByText(/Hall B/)).toHaveLength(2);
  });

  it("has a breadcrumb back to My sessions", async () => {
    show();
    await screen.findByRole("heading", { level: 1 });

    const crumb = within(
      screen.getByRole("navigation", { name: "Breadcrumb" }),
    );
    expect(crumb.getByRole("link", { name: "My sessions" })).toHaveAttribute(
      "href",
      SESSION_ROUTES.list,
    );
    expect(crumb.getByText(upcoming.title)).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("shows Edit details and Open live console as disabled, with the reason", async () => {
    show();
    await screen.findByRole("heading", { level: 1 });

    expect(screen.getByRole("button", { name: "Edit details" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Open live console" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Edit details" }),
    ).toHaveAccessibleDescription(
      "Editing a session and the live console are not available yet.",
    );
  });
});

describe("SessionDetail: the cards", () => {
  it("lists the others presenting, with their role, and leaves the caller out", async () => {
    show();
    await screen.findByRole("heading", { level: 1 });

    const people = card("Co-speakers");
    expect(people.getByText("Vikram Mehta")).toBeInTheDocument();
    expect(people.getByText("Moderator")).toBeInTheDocument();
    expect(people.queryByText("Ananya Rao")).toBeNull();
  });

  it("says so when the speaker presents alone", async () => {
    show({
      ...upcoming,
      speakers: [{ name: "Ananya Rao", role: "speaker", isYou: true }],
    });
    await screen.findByRole("heading", { level: 1 });

    expect(card("Co-speakers").getByText(/No co-speakers/)).toBeInTheDocument();
  });

  it("shows seats, the progress bar, a warning in words and the sign-up chart", async () => {
    show();
    await screen.findByRole("heading", { level: 1 });

    const seats = card("Registrations");
    expect(seats.getByText("95")).toBeInTheDocument();
    expect(seats.getByText("of 100 seats")).toBeInTheDocument();
    expect(seats.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "95",
    );
    expect(seats.getByText(/5 seats remaining/)).toBeInTheDocument();
    expect(seats.getByText(/Almost full/)).toBeInTheDocument();
    expect(
      seats.getByRole("img", {
        name: "Daily registrations from 2 Dec to 4 Dec: 10, 20, 5",
      }),
    ).toBeInTheDocument();
  });

  it("shows the booked count without a bar for an online session with no seat limit", async () => {
    show({
      ...upcoming,
      mode: "online",
      hallName: null,
      registrations: { registered: 12, capacity: null },
      registrationTrend: [],
    });
    await screen.findByRole("heading", { level: 1 });

    const seats = card("Registrations");
    expect(seats.getByText(/booked · no seat limit/)).toBeInTheDocument();
    expect(seats.queryByRole("progressbar")).toBeNull();
    expect(seats.queryByRole("img")).toBeNull();
  });

  it("shows attendance, not seats, for a session that is over", async () => {
    show({
      ...upcoming,
      startAt: "2020-06-14T09:30:00.000Z",
      endAt: "2020-06-14T10:15:00.000Z",
      attended: 41,
      registrationTrend: [],
    });
    await screen.findByRole("heading", { level: 1 });

    const attendance = card("Attendance");
    expect(attendance.getByText("41")).toBeInTheDocument();
    expect(attendance.getByText("attended")).toBeInTheDocument();
    expect(attendance.getByText("95 booked a seat")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("says a draft is not scheduled, has no seats yet, and a cancelled one takes no bookings", async () => {
    show({
      ...upcoming,
      status: "draft",
      startAt: null,
      endAt: null,
      hallName: null,
      registrations: { registered: 0, capacity: null },
      registrationTrend: [],
    });
    await screen.findByRole("heading", { level: 1 });

    expect(screen.getByText("Not scheduled yet")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(
      screen.getByText("Registrations open once the session is scheduled."),
    ).toBeInTheDocument();
  });

  it("says a cancelled session takes no bookings", async () => {
    show({ ...upcoming, status: "cancelled", registrationTrend: [] });
    await screen.findByRole("heading", { level: 1 });

    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(
      screen.getByText("This session was cancelled, so it takes no bookings."),
    ).toBeInTheDocument();
  });

  it("shows the room with its seats, the format and the join link of an online session", async () => {
    show({
      ...upcoming,
      mode: "hybrid",
      onlineUrl: "https://meet.example.com/abc",
    });
    await screen.findByRole("heading", { level: 1 });

    const logistics = card("Room & logistics");
    expect(logistics.getByText("Hall B · 100 seats")).toBeInTheDocument();
    expect(logistics.getByText("Hybrid")).toBeInTheDocument();
    expect(
      logistics.getByRole("link", { name: "https://meet.example.com/abc" }),
    ).toHaveAttribute("href", "https://meet.example.com/abc");
  });

  it("keeps the About, Materials and layout parts that have no source yet, marked Static", async () => {
    show();
    await screen.findByRole("heading", { level: 1 });

    expect(
      within(
        screen.getByRole("region", { name: "About this session" }),
      ).getByText("Static"),
    ).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("region", { name: "Presentation materials" }),
      ).getByText("Static"),
    ).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("region", { name: "Room & logistics" }),
      ).getByText("Static"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Uploading files is not available yet"),
    ).toBeInTheDocument();
  });
});

describe("SessionDetail: the Polls tab", () => {
  it("has an Overview tab first and a Polls tab that stays on the same page", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("heading", { level: 1 });

    expect(
      screen.getByRole("tab", { name: "Overview", selected: true }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Polls panel/)).not.toBeVisible();

    await user.click(screen.getByRole("tab", { name: "Polls" }));

    // The panel is told which session this is, in the event's own zone, with the room size.
    expect(
      screen.getByText(
        `Polls panel · ${SESSION_ID} · ${upcoming.title} · Asia/Kolkata · room 95`,
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 1, name: upcoming.title }),
    ).toBeInTheDocument();
  });

  it("tells the Polls tab when the event or the session is a draft, or the session is cancelled", async () => {
    const user = userEvent.setup();
    show({
      ...upcoming,
      status: "draft",
      startAt: null,
      endAt: null,
      event: { ...upcoming.event, status: "draft" },
    });

    await user.click(await screen.findByRole("tab", { name: "Polls" }));

    expect(screen.getByText(/· event draft · session draft/)).toBeVisible();
  });

  it("tells the Polls tab when the session was cancelled", async () => {
    const user = userEvent.setup();
    show({ ...upcoming, status: "cancelled" });

    await user.click(await screen.findByRole("tab", { name: "Polls" }));

    expect(screen.getByText(/· cancelled/)).toBeVisible();
  });

  it("tells the Polls tab when the session is running now", async () => {
    const user = userEvent.setup();
    show({
      ...upcoming,
      startAt: "2020-01-01T00:00:00.000Z",
      endAt: "2099-01-01T00:00:00.000Z",
    });

    await user.click(await screen.findByRole("tab", { name: "Polls" }));

    expect(screen.getByText(/· live/)).toBeVisible();
  });
});

describe("SessionDetail: failures", () => {
  it("says the session was not found (404) with a way back and no retry", async () => {
    api.getMine.mockRejectedValue(new ApiError(404, "NOT_FOUND", "Not found"));
    renderWithClient(<SessionDetail sessionId={SESSION_ID} />);

    // Also the last crumb of the breadcrumb: the alert's title is the paragraph.
    expect(
      await screen.findByText("Session not found", { selector: "p" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to my sessions" }),
    ).toHaveAttribute("href", SESSION_ROUTES.list);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(api.getMine).toHaveBeenCalledTimes(1);
  });

  it("offers Try again for another failure, and loads the session on retry", async () => {
    const user = userEvent.setup();
    api.getMine.mockRejectedValue(
      new ApiError(503, "SERVICE_UNAVAILABLE", "Busy"),
    );
    renderWithClient(<SessionDetail sessionId={SESSION_ID} />);

    expect(
      await screen.findByText("We couldn't load this session"),
    ).toBeInTheDocument();
    expect(screen.getByText("Busy")).toBeInTheDocument();

    api.getMine.mockResolvedValue(upcoming);
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: upcoming.title }),
    ).toBeInTheDocument();
  });
});

describe("SessionDetailSkeleton", () => {
  it("is announced as loading", () => {
    render(<SessionDetailSkeleton />);
    expect(
      screen.getByRole("status", { name: "Loading session" }),
    ).toBeInTheDocument();
  });
});
