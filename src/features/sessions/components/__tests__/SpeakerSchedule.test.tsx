/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { renderWithClient } from "../../__fixtures__/render";
import { sessionApiService } from "../../api/session-api.service";
import type {
  ScheduleDayDto,
  ScheduleItemDto,
} from "../../schemas/speaker-schedule.schemas";
import { SpeakerSchedule } from "../SpeakerSchedule";

jest.mock("../../api/session-api.service", () => ({
  sessionApiService: { listScheduleDays: jest.fn(), getScheduleDay: jest.fn() },
}));
const api = jest.mocked(sessionApiService);

// 10:00 IST on Friday 4 Dec 2026: the first session below is running.
const NOW = new Date("2026-12-04T04:30:00Z");
const REAL_TIMERS = [
  "hrtime",
  "nextTick",
  "performance",
  "queueMicrotask",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "requestIdleCallback",
  "cancelIdleCallback",
  "setImmediate",
  "clearImmediate",
  "setInterval",
  "clearInterval",
  "setTimeout",
  "clearTimeout",
] as const;

const EVENT = {
  id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
  slug: "summit",
  title: "Summit 2026",
  timezone: "Asia/Kolkata",
  status: "published" as const,
};

const item = (
  n: number,
  title: string,
  over: Partial<ScheduleItemDto> = {},
): ScheduleItemDto => ({
  id: `8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f0${n}`,
  title,
  type: "talk",
  mode: "in_person",
  status: "scheduled",
  // 10:00 – 10:45 IST on 4 Dec.
  startAt: "2026-12-04T04:30:00.000Z",
  endAt: "2026-12-04T05:15:00.000Z",
  hallName: "Hall B",
  isMine: true,
  speakers: [
    { name: "Ananya Rao", isYou: true },
    { name: "Vikram Mehta", isYou: false },
  ],
  registrations: { registered: 38, capacity: 40 },
  event: EVENT,
  ...over,
});

const scaling = item(1, "Scaling Next.js Applications");
const handsOn = item(2, "Hands-on: type-safe APIs", {
  type: "workshop",
  // 14:00 – 16:00 IST.
  startAt: "2026-12-04T08:30:00.000Z",
  endAt: "2026-12-04T10:30:00.000Z",
  hallName: "Lab 3",
  speakers: [{ name: "Ananya Rao", isYou: true }],
  registrations: { registered: 38, capacity: null },
});
const others = item(3, "Designing accessible data tables", {
  isMine: false,
  hallName: "Hall A",
  startAt: "2026-12-04T06:00:00.000Z",
  endAt: "2026-12-04T06:45:00.000Z",
  speakers: [{ name: "Meera Joshi", isYou: false }],
});

const mineDays: ScheduleDayDto[] = [
  { date: "2026-12-03", count: 1 },
  { date: "2026-12-04", count: 2 },
  { date: "2026-12-05", count: 1 },
];
const programmeDays: ScheduleDayDto[] = [
  ...mineDays,
  { date: "2026-12-06", count: 4 },
];

const serverError = () => new ApiError(500, "SERVER_ERROR", "Server error");
const never = () => new Promise<never>(() => {});

function userEv() {
  return userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: [...REAL_TIMERS] });
  jest.clearAllMocks();
  api.listScheduleDays.mockImplementation(async ({ scope } = {}) =>
    scope === "programme" ? programmeDays : mineDays,
  );
  api.getScheduleDay.mockImplementation(async ({ date, scope }) => {
    if (date !== "2026-12-04") return [];
    return scope === "programme"
      ? [scaling, others, handsOn]
      : [scaling, handsOn];
  });
});
afterEach(() => jest.useRealTimers());

describe("SpeakerSchedule: the day", () => {
  it("opens on today and lists its sessions, earliest first, with the co-speaker and the seats", async () => {
    renderWithClient(<SpeakerSchedule />);

    const link = await screen.findByRole("link", {
      name: "Scaling Next.js Applications",
    });
    expect(link).toHaveAttribute(
      "href",
      "/speaker/sessions/8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f01",
    );
    expect(
      screen.getByText(/Hall B · Talk · with Vikram Mehta · 38 \/ 40 seats/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Fri 4 Dec 2026" }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 sessions")).toBeInTheDocument();
    expect(api.getScheduleDay).toHaveBeenCalledWith({
      date: "2026-12-04",
      scope: "mine",
    });
  });

  it("shows the start time and the length of each session", async () => {
    renderWithClient(<SpeakerSchedule />);

    await screen.findByRole("link", { name: "Scaling Next.js Applications" });

    expect(screen.getByText("10:00")).toBeInTheDocument();
    expect(screen.getByText("45 min")).toBeInTheDocument();
    expect(screen.getByText("14:00")).toBeInTheDocument();
    expect(screen.getByText("2 h")).toBeInTheDocument();
  });

  it("marks the session that is running as live, and the speaker's own sessions as theirs", async () => {
    renderWithClient(<SpeakerSchedule />);

    await screen.findByRole("link", { name: "Scaling Next.js Applications" });

    expect(screen.getAllByText("Live now")).toHaveLength(1);
    expect(screen.getAllByText("Your session")).toHaveLength(2);
  });

  it("calls a session with no hall Online and gives the count without a limit", async () => {
    api.getScheduleDay.mockResolvedValue([
      item(4, "Remote keynote", {
        hallName: null,
        mode: "online",
        type: "keynote",
        registrations: { registered: 248, capacity: null },
        speakers: [{ name: "Ananya Rao", isYou: true }],
      }),
    ]);
    renderWithClient(<SpeakerSchedule />);

    expect(
      await screen.findByText(/Online · Keynote · 248 registered/),
    ).toBeInTheDocument();
  });

  it("shows a cancelled session struck through with a Cancelled badge", async () => {
    api.getScheduleDay.mockResolvedValue([
      item(5, "Cancelled panel", { status: "cancelled" }),
    ]);
    renderWithClient(<SpeakerSchedule />);

    const link = await screen.findByRole("link", { name: "Cancelled panel" });

    expect(link).toHaveClass("line-through");
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.queryByText("Live now")).not.toBeInTheDocument();
    expect(screen.queryByText("Your session")).not.toBeInTheDocument();
  });

  it("says when the whole event is cancelled", async () => {
    api.getScheduleDay.mockResolvedValue([
      item(6, "Closing talk", {
        event: { ...EVENT, status: "cancelled" },
      }),
    ]);
    renderWithClient(<SpeakerSchedule />);

    await screen.findByRole("link", { name: "Closing talk" });

    expect(screen.getByText("Event cancelled")).toBeInTheDocument();
  });
});

describe("SpeakerSchedule: the calendar", () => {
  it("moves to another day and shows the skeleton, not the old day's rows, while it loads", async () => {
    const user = userEv();
    renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });
    // A past day is not fetched ahead, so it is a real load.
    api.getScheduleDay.mockImplementationOnce(never);

    await user.click(screen.getByRole("button", { name: "Previous day" }));

    expect(
      await screen.findByRole("status", { name: "Loading the day's sessions" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Scaling Next.js Applications" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Thu 3 Dec 2026" }),
    ).toBeInTheDocument();
    expect(api.getScheduleDay).toHaveBeenLastCalledWith({
      date: "2026-12-03",
      scope: "mine",
    });
  });

  it("says so when a day has no sessions of yours", async () => {
    const user = userEv();
    renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });

    // The mock answers an empty day for every date but 4 Dec, so the next day is an empty one.
    await user.click(screen.getByRole("button", { name: "Next day" }));
    await screen.findByText("You have no sessions on this day");

    expect(screen.getByText(/switch to Full programme/i)).toBeInTheDocument();
  });

  it("opens on the next day with a session when today has none", async () => {
    api.listScheduleDays.mockResolvedValue([
      { date: "2026-12-10", count: 1 },
      { date: "2026-12-12", count: 1 },
    ]);
    renderWithClient(<SpeakerSchedule />);

    await screen.findByRole("heading", { name: "Thu 10 Dec 2026" });

    expect(api.getScheduleDay).toHaveBeenCalledWith({
      date: "2026-12-10",
      scope: "mine",
    });
  });
});

describe("SpeakerSchedule: Full programme", () => {
  it("asks for the programme, adds other speakers' sessions and links them to the public page", async () => {
    const user = userEv();
    renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });

    await user.click(screen.getByRole("button", { name: "Full programme" }));

    const link = await screen.findByRole("link", {
      name: "Designing accessible data tables",
    });
    expect(link).toHaveAttribute(
      "href",
      "/events/summit/sessions/8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f03",
    );
    // The other speaker's session names its presenter, and is not tinted as the speaker's own.
    expect(screen.getByText(/Hall A · Talk · Meera Joshi/)).toBeInTheDocument();
    expect(screen.getAllByText("Your session")).toHaveLength(2);
    expect(api.listScheduleDays).toHaveBeenLastCalledWith({
      scope: "programme",
    });
    expect(api.getScheduleDay).toHaveBeenCalledWith({
      date: "2026-12-04",
      scope: "programme",
    });
  });

  it("goes back to the speaker's own sessions", async () => {
    const user = userEv();
    renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });
    await user.click(screen.getByRole("button", { name: "Full programme" }));
    await screen.findByRole("link", {
      name: "Designing accessible data tables",
    });

    await user.click(screen.getByRole("button", { name: "My items" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("link", {
          name: "Designing accessible data tables",
        }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole("link", { name: "Scaling Next.js Applications" }),
    ).toBeInTheDocument();
  });
});

describe("SpeakerSchedule: loading, empty and error", () => {
  it("shows a skeleton while the days load", () => {
    api.listScheduleDays.mockImplementation(never);
    renderWithClient(<SpeakerSchedule />);

    expect(
      screen.getByRole("status", { name: "Loading your schedule" }),
    ).toBeInTheDocument();
  });

  it("says there is nothing yet, and shows no calendar, when the speaker has no sessions at all", async () => {
    api.listScheduleDays.mockResolvedValue([]);
    renderWithClient(<SpeakerSchedule />);

    expect(
      await screen.findByText("No sessions in your schedule yet"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Next day" }),
    ).not.toBeInTheDocument();
  });

  it("explains a failed schedule and loads it again on Try again", async () => {
    // The hook retries a failure, so it must keep failing until the person asks again.
    api.listScheduleDays.mockRejectedValue(serverError());
    const user = userEv();
    renderWithClient(<SpeakerSchedule />);
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("We couldn't load your schedule"),
    ).toBeInTheDocument();
    api.listScheduleDays.mockResolvedValue(mineDays);

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("link", { name: "Scaling Next.js Applications" }),
    ).toBeInTheDocument();
  });

  it("explains a failed day on its own, keeping the calendar, and retries it", async () => {
    api.getScheduleDay.mockRejectedValue(serverError());
    const user = userEv();
    renderWithClient(<SpeakerSchedule />);
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("We couldn't load this day"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Next day" }),
    ).toBeInTheDocument();
    api.getScheduleDay.mockResolvedValue([scaling, handsOn]);

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("link", { name: "Scaling Next.js Applications" }),
    ).toBeInTheDocument();
  });
});

describe("SpeakerSchedule: the side cards", () => {
  it("shows only the offline card, with the real time it was last synced", async () => {
    renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });

    expect(screen.queryByText("Static")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Available offline" }),
    ).toBeInTheDocument();
    // Fetched "now" (10:00 IST in these tests), so it says today.
    expect(screen.getByText("Last synced today, 10:00")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Organizer notes" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Upcoming commitments" }),
    ).not.toBeInTheDocument();
  });

  it("has no export-to-calendar control", async () => {
    renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });

    expect(
      screen.queryByRole("button", { name: /export/i }),
    ).not.toBeInTheDocument();
  });
});

// What is kept on the device (the persist rule) is covered in persist-rule.test.ts; here is what the
// page does so that there is something to keep, and what it shows when the connection is gone.
describe("SpeakerSchedule: offline", () => {
  const noConnection = () =>
    new ApiError(0, "NETWORK_ERROR", "Could not reach the server");

  afterEach(() => act(() => onlineManager.setOnline(true)));

  it("fetches the next seven days with sessions ahead, never a past day", async () => {
    api.listScheduleDays.mockResolvedValue(
      [3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => ({
        date: `2026-12-${String(n).padStart(2, "0")}`,
        count: 1,
      })),
    );
    renderWithClient(<SpeakerSchedule />);

    await waitFor(() =>
      expect(api.getScheduleDay).toHaveBeenCalledWith({
        date: "2026-12-10",
        scope: "mine",
      }),
    );

    const asked = api.getScheduleDay.mock.calls.map(([query]) => query.date);
    expect(asked.sort()).toEqual([
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
    ]);
  });

  it("keeps showing the saved calendar and day when a refresh fails with no connection", async () => {
    const { client } = renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });
    api.listScheduleDays.mockRejectedValue(noConnection());
    api.getScheduleDay.mockRejectedValue(noConnection());

    await act(() => client.refetchQueries({ queryKey: ["sessions", "mine"] }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Scaling Next.js Applications" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Next day" }),
    ).toBeInTheDocument();
  });

  it("still shows a real error (a 500) on a refresh, not the saved copy", async () => {
    const { client } = renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });
    api.getScheduleDay.mockRejectedValue(serverError());

    await act(() => client.refetchQueries({ queryKey: ["sessions", "mine"] }));

    expect(
      await screen.findByText("We couldn't load this day"),
    ).toBeInTheDocument();
  });

  it("says a day that was never saved is not on this device, keeps the calendar, and loads it when back online", async () => {
    const user = userEv();
    renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });
    act(() => onlineManager.setOnline(false));

    // 3 Dec is past, so it was not fetched ahead.
    await user.click(screen.getByRole("button", { name: "Previous day" }));

    expect(
      await screen.findByText("This day isn't saved on this device"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Thu 3 Dec 2026" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Next day" }),
    ).toBeInTheDocument();

    act(() => onlineManager.setOnline(true));

    expect(
      await screen.findByText("You have no sessions on this day"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("This day isn't saved on this device"),
    ).not.toBeInTheDocument();
  });

  it("says the same when the day's request fails with no answer at all", async () => {
    const user = userEv();
    renderWithClient(<SpeakerSchedule />);
    await screen.findByRole("link", { name: "Scaling Next.js Applications" });
    api.getScheduleDay.mockRejectedValue(noConnection());

    await user.click(screen.getByRole("button", { name: "Previous day" }));

    expect(
      await screen.findByText("This day isn't saved on this device"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
