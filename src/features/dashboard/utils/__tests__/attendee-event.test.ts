import type { MyTicketDto } from "@/src/features/registrations";
import {
  currentOrNextTicket,
  eventDayProgress,
  eventsToList,
  isHappeningNow,
} from "../attendee-event";

// "Now" is Fri 4 Dec 2026, 10:00 IST.
const NOW = "2026-12-04T04:30:00.000Z";

let counter = 0;
function ticket(
  startAt: string,
  endAt: string,
  over: {
    registration?: Partial<MyTicketDto["registration"]>;
    event?: Partial<MyTicketDto["event"]>;
  } = {},
): MyTicketDto {
  counter += 1;
  const id = `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`;
  return {
    registration: {
      id,
      eventId: id,
      status: "registered",
      ticketCode: "ES7K3Q9PX2",
      amount: 0,
      currency: "USD",
      reason: null,
      registeredAt: "2026-11-01T00:00:00.000Z",
      ...over.registration,
    } as MyTicketDto["registration"],
    event: {
      id,
      slug: `event-${counter}`,
      title: `Event ${counter}`,
      status: "published",
      startAt,
      endAt,
      timezone: "Asia/Kolkata",
      registrationClosesAt: null,
      venueName: "Convention Centre",
      venueCity: "Pune",
      ...over.event,
    },
    bookedSessionCount: 2,
  };
}

// Running now: started on 3 Dec, ends on 5 Dec.
const running = () =>
  ticket("2026-12-03T03:30:00.000Z", "2026-12-05T12:30:00.000Z");
const later = () =>
  ticket("2026-12-20T03:30:00.000Z", "2026-12-20T12:30:00.000Z");

describe("isHappeningNow", () => {
  it("is true between the start and the end, false before and after", () => {
    const event = {
      startAt: "2026-12-04T03:30:00.000Z",
      endAt: "2026-12-04T12:30:00.000Z",
    };

    expect(isHappeningNow(event, NOW)).toBe(true);
    expect(isHappeningNow(event, "2026-12-04T03:00:00.000Z")).toBe(false);
    expect(isHappeningNow(event, "2026-12-04T12:30:00.000Z")).toBe(false);
  });
});

describe("currentOrNextTicket", () => {
  it("is the event running now, ahead of one still to come", () => {
    const now = running();

    expect(currentOrNextTicket([now, later()], NOW)).toBe(now);
  });

  it("is the next event when none is running", () => {
    const next = later();

    expect(currentOrNextTicket([next], NOW)).toBe(next);
  });

  it("skips a ticket the user cancelled, an event the organizer cancelled and a payment still pending", () => {
    const usable = later();

    expect(
      currentOrNextTicket(
        [
          ticket("2026-12-03T03:30:00.000Z", "2026-12-05T12:30:00.000Z", {
            registration: { status: "cancelled" },
          }),
          ticket("2026-12-03T03:30:00.000Z", "2026-12-05T12:30:00.000Z", {
            event: { status: "cancelled" },
          }),
          ticket("2026-12-03T03:30:00.000Z", "2026-12-05T12:30:00.000Z", {
            registration: { status: "pending_payment" },
          }),
          usable,
        ],
        NOW,
      ),
    ).toBe(usable);
  });

  it("skips an event that has ended by now, though the list was fetched before", () => {
    const over = ticket("2026-12-03T03:30:00.000Z", "2026-12-04T04:00:00.000Z");
    const next = later();

    expect(currentOrNextTicket([over, next], NOW)).toBe(next);
  });

  it("is null for no tickets", () => {
    expect(currentOrNextTicket([], NOW)).toBeNull();
  });
});

describe("eventsToList", () => {
  it("lists tickets that are on and events the organizer cancelled; drops the user's own cancelled ticket", () => {
    const on = later();
    const cancelledByOrganizer = ticket(
      "2026-12-21T03:30:00.000Z",
      "2026-12-21T12:30:00.000Z",
      { event: { status: "cancelled" }, registration: { status: "cancelled" } },
    );
    const cancelledByUser = ticket(
      "2026-12-22T03:30:00.000Z",
      "2026-12-22T12:30:00.000Z",
      { registration: { status: "cancelled" } },
    );

    expect(
      eventsToList([on, cancelledByOrganizer, cancelledByUser], 5),
    ).toEqual([on, cancelledByOrganizer]);
  });

  it("stops at the limit and keeps the order it was given", () => {
    const list = [running(), later(), later()];

    expect(eventsToList(list, 2)).toEqual([list[0], list[1]]);
  });
});

describe("eventDayProgress", () => {
  const event = {
    startAt: "2026-12-03T03:30:00.000Z",
    endAt: "2026-12-05T12:30:00.000Z",
    timezone: "Asia/Kolkata",
  };

  it("is the day of the event in its own zone, out of the total", () => {
    expect(eventDayProgress(event, "2026-12-03T05:00:00.000Z")).toEqual({
      day: 1,
      total: 3,
    });
    expect(eventDayProgress(event, NOW)).toEqual({ day: 2, total: 3 });
    expect(eventDayProgress(event, "2026-12-05T10:00:00.000Z")).toEqual({
      day: 3,
      total: 3,
    });
  });

  it("names the day by the event's zone: 00:30 IST on the 4th is still the 4th although it is the 3rd in UTC", () => {
    expect(eventDayProgress(event, "2026-12-03T19:00:00.000Z").day).toBe(2);
  });

  it("is day 1 of 1 for a one-day event", () => {
    expect(
      eventDayProgress(
        {
          startAt: "2026-12-04T03:30:00.000Z",
          endAt: "2026-12-04T12:30:00.000Z",
          timezone: "Asia/Kolkata",
        },
        NOW,
      ),
    ).toEqual({ day: 1, total: 1 });
  });

  it("never goes outside 1..total, even for a moment before or after the event", () => {
    expect(eventDayProgress(event, "2026-11-01T00:00:00.000Z").day).toBe(1);
    expect(eventDayProgress(event, "2026-12-30T00:00:00.000Z").day).toBe(3);
  });
});
