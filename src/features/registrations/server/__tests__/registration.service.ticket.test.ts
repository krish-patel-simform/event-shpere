import { NotFoundError } from "../../../../core/http/errors";
import {
  actor,
  eventId,
  NOW,
  setupRegistrationService,
  ticketRow,
  userId,
} from "../../__fixtures__/registration-service";
import { myTicketSchema } from "../../schemas/registrations.schemas";

// Empty factory: the DB client and env are never loaded.
jest.mock("../registration.repository", () => ({}));

describe("registrationService.getMyTicket", () => {
  it("reads ONE registration of the signed-in user for this event, whatever its state", async () => {
    const { service, repo } = setupRegistrationService();
    repo.listOwnRegistrations.mockResolvedValue({
      rows: [ticketRow],
      total: 1,
    });

    await service.getMyTicket(eventId, actor);

    expect(repo.listOwnRegistrations).toHaveBeenCalledWith({
      userId,
      eventId,
      // A cancelled ticket and a past or cancelled event still have their page.
      status: "all",
      when: "all",
      now: NOW,
      limit: 1,
      offset: 0,
    });
  });

  it("answers the ticket in the shape of a row of My tickets, matching the schema", async () => {
    const { service, repo } = setupRegistrationService();
    repo.listOwnRegistrations.mockResolvedValue({
      rows: [ticketRow],
      total: 1,
    });

    const ticket = await service.getMyTicket(eventId, actor);

    expect(() => myTicketSchema.parse(ticket)).not.toThrow();
    expect(ticket.event.id).toBe(ticketRow.event.id);
    expect(ticket.registration.ticketCode).toBe(
      ticketRow.registration.ticketCode,
    );
  });

  it("never exposes the owner or the internal dates", async () => {
    const { service, repo } = setupRegistrationService();
    repo.listOwnRegistrations.mockResolvedValue({
      rows: [ticketRow],
      total: 1,
    });

    const ticket = await service.getMyTicket(eventId, actor);

    expect(ticket.registration).not.toHaveProperty("userId");
    expect(ticket.registration).not.toHaveProperty("updatedAt");
  });

  it("only ever asks for the signed-in user, never for an id it was given", async () => {
    const { service, repo } = setupRegistrationService();
    repo.listOwnRegistrations.mockResolvedValue({
      rows: [ticketRow],
      total: 1,
    });

    await service.getMyTicket(eventId, actor);

    expect(repo.listOwnRegistrations.mock.calls[0][0].userId).toBe(userId);
  });

  it("answers 404 for an event the person never registered for, or one that is not theirs", async () => {
    const { service, repo } = setupRegistrationService();
    repo.listOwnRegistrations.mockResolvedValue({ rows: [], total: 0 });

    await expect(service.getMyTicket(eventId, actor)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
