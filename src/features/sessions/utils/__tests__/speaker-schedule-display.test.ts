import type { ScheduleItemDto } from "../../schemas/speaker-schedule.schemas";
import {
  clampDay,
  coSpeakerNames,
  isLiveNow,
  placeAndType,
  presentersText,
  scheduleWindow,
  seatsText,
  sessionCountText,
} from "../speaker-schedule-display";

const item = (over: Partial<ScheduleItemDto> = {}): ScheduleItemDto => ({
  id: "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12",
  title: "Scaling Next.js",
  type: "talk",
  mode: "in_person",
  status: "scheduled",
  startAt: "2026-12-12T04:30:00.000Z",
  endAt: "2026-12-12T05:15:00.000Z",
  hallName: "Hall B",
  isMine: true,
  speakers: [
    { name: "Ananya Rao", isYou: true },
    { name: "Vikram Mehta", isYou: false },
  ],
  registrations: { registered: 38, capacity: 40 },
  event: {
    id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
    slug: "summit",
    title: "Summit 2026",
    timezone: "Asia/Kolkata",
    status: "published",
  },
  ...over,
});

describe("scheduleWindow", () => {
  it("opens on today when there are no sessions at all", () => {
    expect(scheduleWindow([], "2026-12-16")).toEqual({
      min: "2026-12-16",
      max: "2026-12-16",
      start: "2026-12-16",
    });
  });

  it("covers the first to the last session day and opens on the next one", () => {
    expect(
      scheduleWindow(["2026-12-20", "2026-12-18", "2026-12-25"], "2026-12-16"),
    ).toEqual({ min: "2026-12-16", max: "2026-12-25", start: "2026-12-18" });
  });

  it("opens on today when today has a session", () => {
    expect(
      scheduleWindow(["2026-12-16", "2026-12-18"], "2026-12-16").start,
    ).toBe("2026-12-16");
  });

  it("reaches back to a past session and opens on the last one when all are past", () => {
    expect(scheduleWindow(["2026-12-01", "2026-12-03"], "2026-12-16")).toEqual({
      min: "2026-12-01",
      max: "2026-12-16",
      start: "2026-12-03",
    });
  });
});

describe("clampDay", () => {
  const window = {
    min: "2026-12-10",
    max: "2026-12-20",
    start: "2026-12-12",
  };

  it("keeps a day inside the range", () => {
    expect(clampDay("2026-12-15", window)).toBe("2026-12-15");
  });

  it("pulls a day before the range to its first day, and one after to its last", () => {
    expect(clampDay("2026-12-01", window)).toBe("2026-12-10");
    expect(clampDay("2026-12-31", window)).toBe("2026-12-20");
  });
});

describe("presentersText", () => {
  it("names the co-speakers of the speaker's own session, not the speaker", () => {
    expect(presentersText(item())).toBe("with Vikram Mehta");
  });

  it("says nothing for a session the speaker presents alone", () => {
    expect(
      presentersText(item({ speakers: [{ name: "Ananya Rao", isYou: true }] })),
    ).toBe("");
  });

  it("names everyone presenting someone else's session", () => {
    expect(
      presentersText(
        item({
          isMine: false,
          speakers: [
            { name: "Meera Joshi", isYou: false },
            { name: "Karan Iyer", isYou: false },
          ],
        }),
      ),
    ).toBe("Meera Joshi, Karan Iyer");
  });
});

describe("coSpeakerNames", () => {
  it("leaves the signed-in speaker out", () => {
    expect(coSpeakerNames(item())).toEqual(["Vikram Mehta"]);
  });
});

describe("placeAndType", () => {
  it("puts the hall before the format", () => {
    expect(placeAndType(item())).toBe("Hall B · Talk");
  });

  it("calls a session with no hall Online", () => {
    expect(placeAndType(item({ hallName: null, type: "workshop" }))).toBe(
      "Online · Workshop",
    );
  });
});

describe("isLiveNow", () => {
  const start = new Date("2026-12-12T04:30:00.000Z").getTime();

  it("is true from the start up to, not including, the end", () => {
    expect(isLiveNow(item(), start)).toBe(true);
    expect(isLiveNow(item(), start + 44 * 60_000)).toBe(true);
    expect(isLiveNow(item(), start + 45 * 60_000)).toBe(false);
  });

  it("is false before the start", () => {
    expect(isLiveNow(item(), start - 1)).toBe(false);
  });

  it("is never true for a cancelled session", () => {
    expect(isLiveNow(item({ status: "cancelled" }), start + 60_000)).toBe(
      false,
    );
  });
});

describe("seatsText", () => {
  it("shows the hall limit when there is one", () => {
    expect(seatsText(item())).toBe("38 / 40 seats");
  });

  it("shows only the count for a session with no seat limit", () => {
    expect(
      seatsText(item({ registrations: { registered: 248, capacity: null } })),
    ).toBe("248 registered");
  });
});

describe("sessionCountText", () => {
  it("uses the singular for one", () => {
    expect(sessionCountText(1)).toBe("1 session");
    expect(sessionCountText(3)).toBe("3 sessions");
  });
});
