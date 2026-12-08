import {
  NOW,
  rowA,
  sessionA,
  sessionRow,
} from "../../__fixtures__/agenda-server";
import {
  isCancelled,
  isEventEnded,
  seatStateOf,
  toAgendaItemDto,
  toAgendaSessionDto,
  toPlannableSessionDto,
} from "../agenda.dto";

jest.mock("../agenda.repository", () => ({}));

const seats = (extra: Partial<typeof rowA>) =>
  seatStateOf({
    ...rowA,
    requiresRegistration: true,
    myBooked: false,
    ...extra,
  });

describe("seatStateOf", () => {
  it("is none when the session needs no seat, whatever else is true", () => {
    expect(
      seatStateOf({ ...rowA, requiresRegistration: false, myBooked: true }),
    ).toBe("none");
  });

  it("is booked when the person holds a seat, even if the hall is full", () => {
    expect(seats({ myBooked: true, hallCapacity: 10, bookedCount: 10 })).toBe(
      "booked",
    );
  });

  it("is full when every seat of the hall is taken and the person has none", () => {
    expect(seats({ hallCapacity: 10, bookedCount: 10 })).toBe("full");
    expect(seats({ hallCapacity: 10, bookedCount: 11 })).toBe("full");
  });

  it("is open while a seat is free", () => {
    expect(seats({ hallCapacity: 10, bookedCount: 9 })).toBe("open");
  });

  it("is open for an online session: no hall, no seat limit", () => {
    expect(
      seats({ hallName: null, hallCapacity: null, bookedCount: 9999 }),
    ).toBe("open");
  });
});

describe("isCancelled and isEventEnded", () => {
  it("counts a session of a cancelled event as cancelled", () => {
    expect(isCancelled({ ...rowA, eventStatus: "cancelled" })).toBe(true);
    expect(isCancelled({ ...rowA, sessionStatus: "cancelled" })).toBe(true);
    expect(isCancelled(rowA)).toBe(false);
  });

  it("is ended only after the event's last moment", () => {
    const end = rowA.eventEndAt;
    expect(isEventEnded(rowA, new Date(end.getTime() - 1))).toBe(false);
    expect(isEventEnded(rowA, end)).toBe(false);
    expect(isEventEnded(rowA, new Date(end.getTime() + 1))).toBe(true);
  });
});

describe("DTO mappers", () => {
  it("writes times as ISO text and keeps the hall name (null for online)", () => {
    const dto = toAgendaSessionDto(rowA, NOW);
    expect(dto).toMatchObject({
      id: sessionA,
      startsAt: "2026-12-09T11:30:00.000Z",
      endsAt: "2026-12-09T12:15:00.000Z",
      hall: "Hall A",
      eventRegistered: true,
    });
    expect(
      toAgendaSessionDto({ ...rowA, hallName: null }, NOW).hall,
    ).toBeNull();
  });

  it("gives an agenda item its position and when it was added", () => {
    expect(toAgendaItemDto({ ...rowA, position: 2 }, NOW)).toMatchObject({
      position: 2,
      addedAt: "2026-12-05T10:00:00.000Z",
    });
  });

  it("gives a plannable session its inAgenda flag and no position", () => {
    const dto = toPlannableSessionDto({ ...rowA, inAgenda: false }, NOW);
    expect(dto.inAgenda).toBe(false);
    expect(dto).not.toHaveProperty("position");
  });

  it("never leaks the raw row: no user id, no booking count", () => {
    const keys = Object.keys(toAgendaItemDto(rowA, NOW));
    expect(keys).not.toEqual(
      expect.arrayContaining([
        "userId",
        "bookedCount",
        "myBooked",
        "hallCapacity",
      ]),
    );
  });

  it("refuses a row with no times: that is a broken row, not something to show", () => {
    expect(() =>
      toAgendaSessionDto(
        sessionRow(
          sessionA,
          "2026-12-09T11:30:00.000Z",
          "2026-12-09T12:00:00.000Z",
          { startAt: null },
        ),
        NOW,
      ),
    ).toThrow(/no start or end time/);
    expect(() => toAgendaItemDto({ ...rowA, addedAt: null }, NOW)).toThrow(
      /not an agenda row/,
    );
  });
});
