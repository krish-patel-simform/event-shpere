import type { AgendaItemDto } from "../../schemas/agenda.schemas";
import { todaysAgenda } from "../todays-agenda";

// "Now" is 10:00 IST on Wed 9 Dec 2026. The IST day runs from 8 Dec 18:30 UTC to 9 Dec 18:30 UTC.
const NOW = "2026-12-09T04:30:00.000Z";

let counter = 0;
function item(
  startsAt: string,
  endsAt: string,
  over: Partial<AgendaItemDto> = {},
): AgendaItemDto {
  counter += 1;
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`,
    eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    eventSlug: "product-summit",
    eventTitle: "Product Engineering Summit",
    title: `Session ${counter}`,
    type: "talk",
    mode: "in_person",
    startsAt,
    endsAt,
    hall: "Hall A",
    speakers: [],
    seat: "booked",
    capacity: 100,
    cancelled: false,
    eventRegistered: true,
    eventEnded: false,
    position: null,
    addedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  };
}

describe("todaysAgenda", () => {
  it("keeps only the sessions that start on today's IST day, in time order", () => {
    const late = item("2026-12-09T10:00:00.000Z", "2026-12-09T11:00:00.000Z");
    const early = item("2026-12-09T04:30:00.000Z", "2026-12-09T05:15:00.000Z");
    const yesterday = item(
      "2026-12-08T04:30:00.000Z",
      "2026-12-08T05:30:00.000Z",
    );
    const tomorrow = item(
      "2026-12-10T04:30:00.000Z",
      "2026-12-10T05:30:00.000Z",
    );

    expect(todaysAgenda([late, yesterday, early, tomorrow], NOW)).toEqual([
      early,
      late,
    ]);
  });

  it("names the day by IST, not UTC: 00:30 IST is still the 9th, although it is the 8th in UTC", () => {
    const justAfterMidnight = item(
      "2026-12-08T19:00:00.000Z",
      "2026-12-08T20:00:00.000Z",
    );
    const justBeforeMidnight = item(
      "2026-12-09T18:00:00.000Z",
      "2026-12-09T18:25:00.000Z",
    );
    const nextMorning = item(
      "2026-12-09T18:30:00.000Z",
      "2026-12-09T19:30:00.000Z",
    );

    expect(
      todaysAgenda([justAfterMidnight, justBeforeMidnight, nextMorning], NOW),
    ).toEqual([justAfterMidnight, justBeforeMidnight]);
  });

  it("leaves out a cancelled session", () => {
    const live = item("2026-12-09T04:30:00.000Z", "2026-12-09T05:30:00.000Z");
    const cancelled = item(
      "2026-12-09T06:30:00.000Z",
      "2026-12-09T07:30:00.000Z",
      { cancelled: true },
    );

    expect(todaysAgenda([live, cancelled], NOW)).toEqual([live]);
  });

  it("keeps only the first choice of sessions that overlap: the first in agenda order", () => {
    const backup = item("2026-12-09T05:00:00.000Z", "2026-12-09T06:00:00.000Z");
    const firstChoice = item(
      "2026-12-09T05:30:00.000Z",
      "2026-12-09T06:30:00.000Z",
    );
    const alone = item("2026-12-09T08:00:00.000Z", "2026-12-09T09:00:00.000Z");

    // The agenda order puts the later-starting session first: that is the person's choice.
    expect(todaysAgenda([firstChoice, backup, alone], NOW)).toEqual([
      firstChoice,
      alone,
    ]);
    expect(todaysAgenda([backup, firstChoice, alone], NOW)).toEqual([
      backup,
      alone,
    ]);
  });

  it("does not treat back-to-back sessions as a clash", () => {
    const first = item("2026-12-09T04:30:00.000Z", "2026-12-09T05:30:00.000Z");
    const second = item("2026-12-09T05:30:00.000Z", "2026-12-09T06:30:00.000Z");

    expect(todaysAgenda([first, second], NOW)).toEqual([first, second]);
  });

  it("is empty for an empty agenda and for a day with nothing planned", () => {
    expect(todaysAgenda([], NOW)).toEqual([]);
    expect(
      todaysAgenda(
        [item("2026-12-12T04:30:00.000Z", "2026-12-12T05:30:00.000Z")],
        NOW,
      ),
    ).toEqual([]);
  });

  it("does not change the list it is given", () => {
    const a = item("2026-12-09T08:00:00.000Z", "2026-12-09T09:00:00.000Z");
    const b = item("2026-12-09T04:30:00.000Z", "2026-12-09T05:30:00.000Z");
    const input = [a, b];

    todaysAgenda(input, NOW);

    expect(input).toEqual([a, b]);
  });
});
