import { agendaQueryKeys } from "../hooks/agenda-cache";
import { agendaPersistRule } from "../persist-rule";

const item = {
  id: "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  eventSlug: "product-summit",
  eventTitle: "Product Engineering Summit",
  title: "Opening keynote",
  type: "talk",
  mode: "in_person",
  startsAt: "2026-12-09T04:00:00.000Z",
  endsAt: "2026-12-09T05:00:00.000Z",
  hall: "Hall A",
  speakers: ["Meera Joshi"],
  seat: "booked",
  capacity: 100,
  cancelled: false,
  eventRegistered: true,
  eventEnded: false,
  position: null,
  addedAt: "2026-12-05T10:00:00.000Z",
};

describe("agendaPersistRule: the user's own agenda, kept so it opens offline", () => {
  it("names the user's agenda and nothing else of the agenda feature", () => {
    expect(agendaPersistRule.matches(agendaQueryKeys.mine)).toBe(true);
    // The programme the user can still plan from needs a connection anyway: not kept.
    expect(agendaPersistRule.matches(agendaQueryKeys.plannable)).toBe(false);
    expect(agendaPersistRule.matches(["registrations", "tickets"])).toBe(false);
  });

  it("accepts what GET /api/me/agenda answers", () => {
    expect(agendaPersistRule.schema.safeParse([item]).success).toBe(true);
    expect(agendaPersistRule.schema.safeParse([]).success).toBe(true);
  });

  it("rejects stored data of another shape", () => {
    expect(
      agendaPersistRule.schema.safeParse([{ ...item, startsAt: "soon" }])
        .success,
    ).toBe(false);
    expect(agendaPersistRule.schema.safeParse({ items: [item] }).success).toBe(
      false,
    );
  });
});
