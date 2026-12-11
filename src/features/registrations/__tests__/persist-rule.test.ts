import { registrationQueryKeys } from "../hooks/registration-cache";
import { ticketsPersistRule } from "../persist-rule";

const ticket = {
  registration: {
    id: "3f2b8a10-6c4d-4e57-8b19-0a1d2c3e4f01",
    eventId: "6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d",
    status: "registered",
    ticketCode: "ES-7K2M-9QXA",
    amount: 0,
    currency: "USD",
    reason: "free",
    registeredAt: "2026-12-05T10:00:00.000Z",
  },
  event: {
    id: "6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d",
    slug: "product-summit",
    title: "Product Engineering Summit",
    status: "published",
    startAt: "2026-12-09T04:00:00.000Z",
    endAt: "2026-12-11T12:00:00.000Z",
    timezone: "Asia/Kolkata",
    registrationClosesAt: null,
    venueName: "Convention Centre",
    venueCity: "Pune",
  },
  bookedSessionCount: 2,
};
const page = { items: [ticket], meta: { page: 1, pageSize: 10, total: 1 } };

describe("ticketsPersistRule: the user's own tickets, kept so the QR opens at the door with no signal", () => {
  it("names every page and filter of My tickets", () => {
    const params = {
      page: 1,
      pageSize: 10,
      status: "all" as const,
      when: "all" as const,
    };
    expect(
      ticketsPersistRule.matches(registrationQueryKeys.ticketList(params)),
    ).toBe(true);
    expect(ticketsPersistRule.matches(registrationQueryKeys.tickets)).toBe(
      true,
    );
  });

  it("names nothing else of the registrations feature (attendee lists, check-ins, standing in one event)", () => {
    expect(ticketsPersistRule.matches(registrationQueryKeys.mine("e1"))).toBe(
      false,
    );
    expect(
      ticketsPersistRule.matches(registrationQueryKeys.attendees("e1")),
    ).toBe(false);
    expect(ticketsPersistRule.matches(["payments", "history"])).toBe(false);
  });

  it("accepts what the api service returns for a page of tickets: the rows and the page counts", () => {
    expect(ticketsPersistRule.schema.safeParse(page).success).toBe(true);
  });

  it("keeps the ticket code, which is all the QR is drawn from", () => {
    const parsed = ticketsPersistRule.schema.parse(page) as typeof page;

    expect(parsed.items[0].registration.ticketCode).toBe("ES-7K2M-9QXA");
  });

  it("rejects stored data of another shape", () => {
    expect(
      ticketsPersistRule.schema.safeParse({ items: [{ id: 1 }], meta: {} })
        .success,
    ).toBe(false);
    expect(ticketsPersistRule.schema.safeParse([ticket]).success).toBe(false);
  });
});
