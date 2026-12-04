import type { MyPollEventGroupDto } from "../../schemas/my-polls.schemas";
import type { PollDto } from "../../schemas/poll.schemas";
import {
  eventHeading,
  eventTimeStatus,
  firstPollToVote,
  sessionPlace,
  sessionWhen,
} from "../my-polls-display";

const event: MyPollEventGroupDto["event"] = {
  id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
  slug: "summit",
  title: "Summit",
  startAt: "2026-12-03T03:30:00.000Z", // 09:00 IST
  endAt: "2026-12-05T12:30:00.000Z", // 18:00 IST, three days
  timezone: "Asia/Kolkata",
  venue: { name: "Convention Centre", city: "Pune" },
};

const at = (iso: string) => Date.parse(iso);

describe("eventTimeStatus", () => {
  it("is upcoming before the start, live between start and end, ended after", () => {
    expect(eventTimeStatus(event, at("2026-12-02T00:00:00Z"))).toBe("upcoming");
    expect(eventTimeStatus(event, at("2026-12-04T00:00:00Z"))).toBe("live");
    expect(eventTimeStatus(event, at("2026-12-06T00:00:00Z"))).toBe("ended");
  });

  it("is live at the start moment and ended at the end moment", () => {
    expect(eventTimeStatus(event, at(event.startAt))).toBe("live");
    expect(eventTimeStatus(event, at(event.endAt))).toBe("ended");
  });
});

describe("eventHeading", () => {
  it("writes the date block, dates and venue in the event's own zone", () => {
    expect(eventHeading(event, at("2026-12-04T00:00:00Z"))).toEqual({
      day: "03",
      month: "DEC",
      dates: "Thu 3 – Sat 5 Dec 2026",
      venue: "Convention Centre, Pune",
      status: "live",
    });
  });

  it("says Online for an event with no venue", () => {
    expect(
      eventHeading({ ...event, venue: null }, at("2026-12-04T00:00:00Z")).venue,
    ).toBe("Online");
  });
});

describe("sessionWhen", () => {
  it("shows the day and the time range, with the zone", () => {
    expect(
      sessionWhen(
        {
          startAt: "2026-12-03T04:30:00.000Z",
          endAt: "2026-12-03T05:15:00.000Z",
        },
        "Asia/Kolkata",
      ),
    ).toBe("Thu 3 Dec · 10:00 – 10:45 IST");
  });

  it("is null for a session with no slot", () => {
    expect(
      sessionWhen({ startAt: null, endAt: null }, "Asia/Kolkata"),
    ).toBeNull();
  });
});

describe("sessionPlace", () => {
  it("is the hall, or Online without one", () => {
    expect(sessionPlace({ hallName: "Hall A" })).toBe("Hall A");
    expect(sessionPlace({ hallName: null })).toBe("Online");
  });
});

describe("firstPollToVote", () => {
  const poll = (id: string, over: Partial<PollDto> = {}): PollDto => ({
    id,
    sessionId: "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12",
    question: `Question ${id}`,
    type: "single_choice",
    status: "open",
    showResults: false,
    openedAt: "2026-12-03T05:00:00.000Z",
    closedAt: null,
    createdAt: "2026-12-03T04:00:00.000Z",
    options: [],
    myVote: [],
    results: null,
    ...over,
  });
  const group = (polls: PollDto[]): MyPollEventGroupDto => ({
    event,
    sessions: [
      {
        id: "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12",
        title: "Talk",
        startAt: null,
        endAt: null,
        hallName: null,
        speakers: [],
        roomSize: 0,
        polls,
      },
    ],
  });

  it("finds the first open poll the person has not voted in", () => {
    const voted = poll("a", { myVote: ["x"] });
    const found = firstPollToVote([group([voted, poll("b")])]);

    expect(found?.poll.id).toBe("b");
    expect(found?.session.title).toBe("Talk");
  });

  it("finds nothing when every poll is voted or closed", () => {
    expect(
      firstPollToVote([
        group([
          poll("a", { myVote: ["x"] }),
          poll("b", { status: "closed", closedAt: "2026-12-03T06:00:00.000Z" }),
        ]),
      ]),
    ).toBeNull();
    expect(firstPollToVote([])).toBeNull();
  });
});
