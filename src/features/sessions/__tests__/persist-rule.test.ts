import { sessionQueryKeys } from "../hooks/session-cache";
import { speakerSchedulePersistRule } from "../persist-rule";

const day = { date: "2026-12-09", count: 2 };
const item = {
  id: "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12",
  title: "Scaling Next.js",
  type: "talk",
  mode: "in_person",
  status: "scheduled",
  startAt: "2026-12-09T04:30:00.000Z",
  endAt: "2026-12-09T05:15:00.000Z",
  hallName: "Hall B",
  isMine: true,
  speakers: [{ name: "Ananya Rao", isYou: true }],
  registrations: { registered: 38, capacity: 40 },
  event: {
    id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
    slug: "summit",
    title: "Summit 2026",
    timezone: "Asia/Kolkata",
    status: "published",
  },
};

describe("speakerSchedulePersistRule: the speaker's own schedule, kept so it opens offline", () => {
  it("names the calendar's days and every day of the schedule, in both scopes", () => {
    expect(
      speakerSchedulePersistRule.matches(sessionQueryKeys.scheduleDays("mine")),
    ).toBe(true);
    expect(
      speakerSchedulePersistRule.matches(
        sessionQueryKeys.scheduleDays("programme"),
      ),
    ).toBe(true);
    expect(
      speakerSchedulePersistRule.matches(
        sessionQueryKeys.scheduleDay("mine", "2026-12-09"),
      ),
    ).toBe(true);
  });

  it("names nothing else of My sessions, nor anything of the organizer's sessions", () => {
    expect(
      speakerSchedulePersistRule.matches(sessionQueryKeys.mine({ page: 1 })),
    ).toBe(false);
    expect(
      speakerSchedulePersistRule.matches(sessionQueryKeys.mineDetail("s1")),
    ).toBe(false);
    expect(
      speakerSchedulePersistRule.matches(sessionQueryKeys.list("event-1")),
    ).toBe(false);
    expect(speakerSchedulePersistRule.matches(["agenda", "mine"])).toBe(false);
  });

  it("accepts what both schedule routes answer", () => {
    expect(speakerSchedulePersistRule.schema.safeParse([day]).success).toBe(
      true,
    );
    expect(speakerSchedulePersistRule.schema.safeParse([item]).success).toBe(
      true,
    );
    expect(speakerSchedulePersistRule.schema.safeParse([]).success).toBe(true);
  });

  it("rejects stored data of another shape", () => {
    expect(
      speakerSchedulePersistRule.schema.safeParse([{ ...day, count: "two" }])
        .success,
    ).toBe(false);
    expect(
      speakerSchedulePersistRule.schema.safeParse([
        { ...item, startAt: "soon" },
      ]).success,
    ).toBe(false);
    expect(speakerSchedulePersistRule.schema.safeParse({}).success).toBe(false);
  });
});
