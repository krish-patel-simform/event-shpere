import { NotFoundError } from "@/src/core/http";
import type { MyTicketDto } from "@/src/features/registrations";
import { registrationService } from "@/src/features/registrations/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/registrations/server", () => ({
  registrationService: { getMyTicket: jest.fn() },
}));
const service = jest.mocked(registrationService);

const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const path = (id: string) => `/api/me/registrations/${id}`;
const get = (id: string) =>
  call(GET, "GET", path(id), { params: { eventId: id } });

const ticket: MyTicketDto = {
  registration: {
    id: "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f",
    eventId: EVENT_ID,
    status: "registered",
    ticketCode: "ES7K3Q9PX2",
    registeredAt: "2026-12-01T10:00:00.000Z",
    amount: 0,
    currency: "USD",
    reason: "free",
  },
  event: {
    id: EVENT_ID,
    slug: "cloud-native-day",
    title: "Cloud Native Day",
    status: "published",
    startAt: "2026-12-20T04:00:00.000Z",
    endAt: "2026-12-20T12:00:00.000Z",
    timezone: "Asia/Kolkata",
    registrationClosesAt: null,
    venueName: "Hall A",
    venueCity: "Pune",
  },
  bookedSessionCount: 2,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.getMyTicket.mockResolvedValue(ticket);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/registrations/[eventId]", () => {
  it("answers a guest 401", async () => {
    signInAs(null);

    expect((await get(EVENT_ID)).status).toBe(401);
    expect(service.getMyTicket).not.toHaveBeenCalled();
  });

  it("answers someone without REGISTRATION_VIEW_OWN 403", async () => {
    signInAs(userWith([]));

    expect((await get(EVENT_ID)).status).toBe(403);
    expect(service.getMyTicket).not.toHaveBeenCalled();
  });

  it.each(["organizer", "admin"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await get(EVENT_ID)).status).toBe(403);
  });

  it.each(["user", "speaker"] as const)(
    "answers a %s their own ticket, never cached",
    async (role) => {
      signInAs(users[role]);

      const res = await get(EVENT_ID);

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({ data: ticket });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(service.getMyTicket).toHaveBeenCalledWith(EVENT_ID, users[role]);
    },
  );

  it("answers 404 for an event the person has no ticket for", async () => {
    service.getMyTicket.mockRejectedValue(
      new NotFoundError("Ticket not found"),
    );

    const res = await get(EVENT_ID);

    expect(res.status).toBe(404);
    expect((await body(res)).error?.code).toBe("NOT_FOUND");
  });

  it.each(["abc", "123", "1;DROP"])(
    "answers 400 for the event id %s, before the service is asked",
    async (id) => {
      expect((await get(id)).status).toBe(400);
      expect(service.getMyTicket).not.toHaveBeenCalled();
    },
  );

  it("answers 500, not a bad body, when the service answers something that breaks the schema", async () => {
    service.getMyTicket.mockResolvedValue({
      ...ticket,
      event: { ...ticket.event, slug: "" },
    });

    expect((await get(EVENT_ID)).status).toBe(500);
  });

  it("answers 429 when the caller is over the rate limit", async () => {
    rateLimited();

    expect((await get(EVENT_ID)).status).toBe(429);
    expect(service.getMyTicket).not.toHaveBeenCalled();
  });
});
