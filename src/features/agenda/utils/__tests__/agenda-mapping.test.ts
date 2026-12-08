import type { AgendaItemDto } from "../../schemas/agenda.schemas";
import { reorderItems, sessionHref, toAgendaSession } from "../agenda-mapping";

const item = (id: string, position: number | null = null): AgendaItemDto => ({
  id,
  eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  eventSlug: "product-summit",
  eventTitle: "Product Engineering Summit",
  title: `Session ${id}`,
  type: "workshop",
  mode: "in_person",
  startsAt: "2026-12-09T11:30:00.000Z",
  endsAt: "2026-12-09T12:15:00.000Z",
  hall: "Hall A",
  speakers: ["Meera Joshi"],
  seat: "open",
  capacity: 60,
  cancelled: false,
  eventRegistered: true,
  eventEnded: false,
  position,
  addedAt: "2026-12-05T10:00:00.000Z",
});

describe("toAgendaSession", () => {
  it("writes the type as the screens' format and links to the session's page", () => {
    expect(toAgendaSession(item("s1"))).toMatchObject({
      id: "s1",
      format: "Workshop",
      href: "/events/product-summit/sessions/s1",
      capacity: 60,
      eventTitle: "Product Engineering Summit",
      eventRegistered: true,
      eventEnded: false,
    });
  });

  it("leaves capacity out when the hall has no limit", () => {
    expect(
      toAgendaSession({ ...item("s1"), capacity: null }).capacity,
    ).toBeUndefined();
  });

  it("builds the public session address", () => {
    expect(sessionHref("a-b", "x")).toBe("/events/a-b/sessions/x");
  });
});

describe("reorderItems (the optimistic reorder)", () => {
  it("ranks the group 1..n and keeps the group in the places it had", () => {
    const list = [item("a"), item("x"), item("b"), item("c")];

    const next = reorderItems(list, ["c", "a"]);

    expect(next.map((i) => [i.id, i.position])).toEqual([
      ["c", 1],
      ["x", null],
      ["b", null],
      ["a", 2],
    ]);
  });

  it("does not touch the list it was given", () => {
    const list = [item("a"), item("b")];

    reorderItems(list, ["b", "a"]);

    expect(list.map((i) => i.id)).toEqual(["a", "b"]);
  });
});
