import {
  dataDay,
  handsOn,
  keynote,
  OPEN_POLL_ID,
  RENDERING,
  summit,
} from "../../__fixtures__/polls-overview";
import { toOverviewEvents } from "../polls-overview-map";

const [summitEvent, dataEvent] = toOverviewEvents([summit, dataDay]);

describe("toOverviewEvents: the event", () => {
  it("writes the date block, the dates and the venue in the event's own zone", () => {
    // 03:30 UTC is 09:00 in Pune: the same calendar day, so no day moves.
    expect(summitEvent).toMatchObject({
      id: summit.id,
      title: "Product Engineering Summit 2026",
      day: "03",
      month: "DEC",
      dates: "Thu 3 – Sat 5 Dec 2026",
      venue: "Convention Centre, Pune",
      status: "live",
      organizer: summit.organizer,
    });
  });

  it("calls an event with no venue Online, and keeps the status the server gave", () => {
    expect(dataEvent).toMatchObject({ venue: "Online", status: "ended" });
  });

  it("keeps the order the server gave", () => {
    expect(toOverviewEvents([dataDay, summit]).map((e) => e.id)).toEqual([
      dataDay.id,
      summit.id,
    ]);
  });
});

describe("toOverviewEvents: the sessions", () => {
  const [liveSession, quietSession] = summitEvent.sessions;

  it("writes when in the event's zone, and where and who", () => {
    expect(liveSession).toMatchObject({
      id: keynote.id,
      whenLabel: "Thu 3 · 10:00–10:45",
      place: "Hall B",
      speakers: "Ananya Rao, Vikram Mehta",
      status: "live",
    });
  });

  it("passes the poll counts, votes, reach and room size on", () => {
    expect(liveSession).toMatchObject({
      polls: { open: 1, closed: 2, draft: 2 },
      votes: 532,
      reach: 81,
      roomSize: 231,
    });
  });

  it("labels the open poll with when it opened", () => {
    expect(liveSession.openPoll).toEqual({
      id: OPEN_POLL_ID,
      question: RENDERING,
      votes: 186,
      openedLabel: "Opened 10:12",
    });
  });

  it("shows no votes, no room and no speakers as nothing, not as zero", () => {
    expect(quietSession).toMatchObject({
      id: handsOn.id,
      place: "Online",
      speakers: "No speaker yet",
      votes: null,
      reach: null,
      roomSize: null,
      openPoll: null,
    });
  });
});
