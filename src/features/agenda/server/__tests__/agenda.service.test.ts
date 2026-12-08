import {
  actor,
  context,
  NOW,
  rowA,
  rowB,
  rowC,
  sessionA,
  sessionB,
  sessionC,
  sessionD,
  sessionRow,
  setupAgendaService,
  userId,
} from "../../__fixtures__/agenda-server";
import { agendaItemListSchema } from "../../schemas/agenda.schemas";

// Empty factory: the DB client and env are never loaded.
jest.mock("../agenda.repository", () => ({}));

describe("agendaService.listAgenda", () => {
  it("asks for one IST day of the signed-in user's agenda, never another's", async () => {
    const { service, repo } = setupAgendaService();

    await service.listAgenda({ date: "2026-12-09" }, actor);

    expect(repo.listAgendaBetween).toHaveBeenCalledWith(
      userId,
      new Date("2026-12-08T18:30:00.000Z"),
      new Date("2026-12-09T18:30:00.000Z"),
    );
  });

  it("answers the whole agenda, every date, when no date is given", async () => {
    const { service, repo } = setupAgendaService();

    const items = await service.listAgenda({}, actor);

    expect(repo.listAgenda).toHaveBeenCalledWith(userId);
    expect(repo.listAgendaBetween).not.toHaveBeenCalled();
    expect(items).toHaveLength(3);
  });

  it("answers DTOs that match the response contract, with no user or booking ids", async () => {
    const { service, repo } = setupAgendaService();
    repo.listAgendaBetween.mockResolvedValue([{ ...rowB, position: 1 }, rowA]);

    const items = await service.listAgenda({ date: "2026-12-09" }, actor);

    expect(agendaItemListSchema.parse(items)).toHaveLength(2);
    expect(items[0]).toMatchObject({
      id: sessionB,
      position: 1,
      startsAt: "2026-12-09T11:30:00.000Z",
      hall: "Hall A",
      eventEnded: false,
      cancelled: false,
    });
    expect(JSON.stringify(items)).not.toContain(userId);
  });

  it("marks an ended event so the screens can make its sessions read only", async () => {
    const { service, repo } = setupAgendaService();
    repo.listAgendaBetween.mockResolvedValue([
      { ...rowA, eventEndAt: new Date("2026-12-05T18:30:00.000Z") },
    ]);

    const [item] = await service.listAgenda({ date: "2026-12-09" }, actor);

    expect(item.eventEnded).toBe(true);
  });
});

describe("agendaService.listFirstChoices", () => {
  it("answers the first choice of each clash group, so backups are left out", async () => {
    const { service, repo } = setupAgendaService();
    // The agenda order is the rank: A comes before B, so A is the first choice of their clash.
    repo.listAgenda.mockResolvedValue([rowA, rowB, rowC]);

    const items = await service.listFirstChoices(actor);

    expect(items.map((item) => item.id)).toEqual([sessionA, sessionC]);
    expect(repo.listAgenda).toHaveBeenCalledWith(userId);
  });

  it("follows the person's ranking when they put the other session first", async () => {
    const { service, repo } = setupAgendaService();
    repo.listAgenda.mockResolvedValue([rowB, rowA, rowC]);

    const items = await service.listFirstChoices(actor);

    expect(items.map((item) => item.id)).toEqual([sessionB, sessionC]);
  });

  it("leaves a cancelled session out", async () => {
    const { service, repo } = setupAgendaService();
    repo.listAgenda.mockResolvedValue([
      { ...rowC, sessionStatus: "cancelled" },
      rowA,
    ]);

    const items = await service.listFirstChoices(actor);

    expect(items.map((item) => item.id)).toEqual([sessionA]);
  });
});

describe("agendaService.addToAgenda", () => {
  it("adds a session and answers the item, created", async () => {
    const { service, repo } = setupAgendaService();

    const result = await service.addToAgenda(sessionA, actor);

    expect(repo.insertItem).toHaveBeenCalledWith(userId, sessionA);
    expect(result.created).toBe(true);
    expect(result.item).toMatchObject({ id: sessionA, position: null });
  });

  it("is not an error to add twice: the item is answered, not created", async () => {
    const { service, repo } = setupAgendaService();
    repo.insertItem.mockResolvedValue(false);

    const result = await service.addToAgenda(sessionA, actor);

    expect(result.created).toBe(false);
    expect(result.item.id).toBe(sessionA);
  });

  it("asks about the signed-in user's seat in the session", async () => {
    const { service, repo } = setupAgendaService();

    await service.addToAgenda(sessionA, actor);

    expect(repo.findSessionContext).toHaveBeenCalledWith(userId, sessionA);
  });

  it("is a 409 SESSION_REGISTRATION_REQUIRED without a seat in the session, and adds nothing", async () => {
    const { service, repo } = setupAgendaService();
    repo.findSessionContext.mockResolvedValue({
      ...context,
      sessionBooked: false,
    });

    await expect(service.addToAgenda(sessionA, actor)).rejects.toMatchObject({
      status: 409,
      code: "SESSION_REGISTRATION_REQUIRED",
    });
    expect(repo.insertItem).not.toHaveBeenCalled();
  });

  it.each([
    ["there is no such session", undefined],
    ["the session is a draft", { ...context, sessionStatus: "draft" }],
    ["the event is a draft", { ...context, eventStatus: "draft" }],
    [
      "the session has no times yet",
      { ...context, startAt: null, endAt: null },
    ],
  ])("is a 404 when %s", async (_why, found) => {
    const { service, repo } = setupAgendaService();
    repo.findSessionContext.mockResolvedValue(found);

    await expect(service.addToAgenda(sessionA, actor)).rejects.toMatchObject({
      status: 404,
    });
    expect(repo.insertItem).not.toHaveBeenCalled();
  });

  it.each([
    ["the session is cancelled", { ...context, sessionStatus: "cancelled" }],
    ["the event is cancelled", { ...context, eventStatus: "cancelled" }],
  ])("is a 409 SESSION_CANCELLED when %s", async (_why, found) => {
    const { service, repo } = setupAgendaService();
    repo.findSessionContext.mockResolvedValue(found);

    await expect(service.addToAgenda(sessionA, actor)).rejects.toMatchObject({
      status: 409,
      code: "SESSION_CANCELLED",
    });
    expect(repo.insertItem).not.toHaveBeenCalled();
  });

  it.each([
    [
      "the session is over",
      { ...context, endAt: new Date("2026-12-07T08:59:00.000Z") },
    ],
    [
      "the session ends exactly now",
      { ...context, endAt: new Date("2026-12-07T09:00:00.000Z") },
    ],
    [
      "the event has ended",
      { ...context, eventEndAt: new Date("2026-12-07T08:00:00.000Z") },
    ],
  ])("is a 409 SESSION_OVER when %s", async (_why, found) => {
    const { service, repo } = setupAgendaService();
    repo.findSessionContext.mockResolvedValue(found);

    await expect(service.addToAgenda(sessionA, actor)).rejects.toMatchObject({
      status: 409,
      code: "SESSION_OVER",
    });
    expect(repo.insertItem).not.toHaveBeenCalled();
  });
});

describe("agendaService.removeFromAgenda", () => {
  it("removes the pair (the user from the login, the session asked for)", async () => {
    const { service, repo } = setupAgendaService();

    await service.removeFromAgenda(sessionA, actor);

    expect(repo.findAgendaItem).toHaveBeenCalledWith(userId, sessionA);
    expect(repo.deleteItem).toHaveBeenCalledWith(userId, sessionA);
  });

  it("is a 404 for a session that is not in the caller's agenda, and deletes nothing", async () => {
    const { service, repo } = setupAgendaService();
    repo.findAgendaItem.mockResolvedValue(undefined);

    await expect(
      service.removeFromAgenda(sessionA, actor),
    ).rejects.toMatchObject({ status: 404 });
    expect(repo.deleteItem).not.toHaveBeenCalled();
  });

  it("is a 404 when the row vanished before the delete (a double click)", async () => {
    const { service, repo } = setupAgendaService();
    repo.deleteItem.mockResolvedValue(false);

    await expect(
      service.removeFromAgenda(sessionA, actor),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("is a 409 EVENT_ENDED once the event is over: the agenda is kept for reference", async () => {
    const { service, repo } = setupAgendaService();
    repo.findAgendaItem.mockResolvedValue({
      ...rowA,
      eventEndAt: new Date("2026-12-07T08:00:00.000Z"),
    });

    await expect(
      service.removeFromAgenda(sessionA, actor),
    ).rejects.toMatchObject({ status: 409, code: "EVENT_ENDED" });
    expect(repo.deleteItem).not.toHaveBeenCalled();
  });

  it("still removes a session whose seat is gone (cancelled): a leftover row must never be stuck as the first choice", async () => {
    const { service, repo } = setupAgendaService();
    repo.findAgendaItem.mockResolvedValue({ ...rowA, myBooked: false });

    await expect(
      service.removeFromAgenda(sessionA, actor),
    ).resolves.toBeUndefined();
    expect(repo.deleteItem).toHaveBeenCalledWith(userId, sessionA);
  });

  it("still lets someone remove a cancelled session", async () => {
    const { service, repo } = setupAgendaService();
    repo.findAgendaItem.mockResolvedValue({
      ...rowA,
      sessionStatus: "cancelled",
    });

    await expect(
      service.removeFromAgenda(sessionA, actor),
    ).resolves.toBeUndefined();
    expect(repo.deleteItem).toHaveBeenCalled();
  });
});

describe("agendaService.dropSessionAfterSeatCancel", () => {
  it("deletes the pair inside the caller's transaction (the user from the caller, the session given)", async () => {
    const { service, repo, tx } = setupAgendaService();

    await service.dropSessionAfterSeatCancel(sessionA, actor, tx);

    expect(repo.deleteItem).toHaveBeenCalledTimes(1);
    expect(repo.deleteItem).toHaveBeenCalledWith(userId, sessionA, tx);
  });

  it("is not an error when the session was not in the agenda", async () => {
    const { service, repo, tx } = setupAgendaService();
    repo.deleteItem.mockResolvedValue(false);

    await expect(
      service.dropSessionAfterSeatCancel(sessionA, actor, tx),
    ).resolves.toBeUndefined();
  });
});

describe("agendaService.dropEventSessionsAfterTicketCancel", () => {
  it("deletes every session of the event for this user, inside the caller's transaction", async () => {
    const { service, repo, tx } = setupAgendaService();

    await service.dropEventSessionsAfterTicketCancel("event-1", actor, tx);

    expect(repo.deleteItemsOfEvent).toHaveBeenCalledWith(userId, "event-1", tx);
  });
});

describe("agendaService.reorderAgenda", () => {
  it("ranks a clash group: first id is the first choice, positions 1..n in one transaction", async () => {
    const { service, repo, tx } = setupAgendaService();

    const items = await service.reorderAgenda([sessionB, sessionA], actor);

    expect(repo.transaction).toHaveBeenCalledTimes(1);
    expect(repo.setPositions).toHaveBeenCalledWith(
      userId,
      [sessionB, sessionA],
      tx,
    );
    expect(items.map((i) => [i.id, i.position])).toEqual([
      [sessionB, 1],
      [sessionA, 2],
    ]);
    expect(agendaItemListSchema.parse(items)).toHaveLength(2);
  });

  it("locks the agenda before reading it, so the check and the write see one picture", async () => {
    const { service, repo } = setupAgendaService();

    await service.reorderAgenda([sessionB, sessionA], actor);

    expect(repo.lockAgenda.mock.invocationCallOrder[0]).toBeLessThan(
      repo.listAgenda.mock.invocationCallOrder[0],
    );
  });

  it("is a 404 when a session is not in the caller's agenda (someone else's id)", async () => {
    const { service, repo } = setupAgendaService();

    await expect(
      service.reorderAgenda([sessionA, sessionD], actor),
    ).rejects.toMatchObject({ status: 404 });
    expect(repo.setPositions).not.toHaveBeenCalled();
  });

  it("is a 409 NOT_A_CLASH_GROUP for sessions that do not overlap", async () => {
    const { service, repo } = setupAgendaService();

    await expect(
      service.reorderAgenda([sessionA, sessionC], actor),
    ).rejects.toMatchObject({ status: 409, code: "NOT_A_CLASH_GROUP" });
    expect(repo.setPositions).not.toHaveBeenCalled();
  });

  it("is a 409 NOT_A_CLASH_GROUP for part of a group: all of it must be sent", async () => {
    const { service, repo } = setupAgendaService();
    const third = sessionRow(
      sessionD,
      "2026-12-09T12:00:00.000Z",
      "2026-12-09T12:45:00.000Z",
    );
    repo.listAgenda.mockResolvedValue([rowA, rowB, third, rowC]);

    await expect(
      service.reorderAgenda([sessionA, sessionB], actor),
    ).rejects.toMatchObject({ code: "NOT_A_CLASH_GROUP" });
    expect(repo.setPositions).not.toHaveBeenCalled();
  });

  it("accepts a whole group of three", async () => {
    const { service, repo } = setupAgendaService();
    const third = sessionRow(
      sessionD,
      "2026-12-09T12:00:00.000Z",
      "2026-12-09T12:45:00.000Z",
    );
    repo.listAgenda.mockResolvedValue([rowA, rowB, third, rowC]);

    const items = await service.reorderAgenda(
      [sessionD, sessionA, sessionB],
      actor,
    );

    expect(items.map((i) => i.position)).toEqual([1, 2, 3]);
  });

  it("does not count a cancelled session as part of a clash", async () => {
    const { service, repo } = setupAgendaService();
    repo.listAgenda.mockResolvedValue([
      rowA,
      { ...rowB, sessionStatus: "cancelled" },
    ]);

    await expect(
      service.reorderAgenda([sessionA, sessionB], actor),
    ).rejects.toMatchObject({ code: "NOT_A_CLASH_GROUP" });
  });

  it("is a 409 SESSION_REGISTRATION_REQUIRED when one of the sessions has no seat", async () => {
    const { service, repo } = setupAgendaService();
    repo.listAgenda.mockResolvedValue([rowA, { ...rowB, myBooked: false }]);

    await expect(
      service.reorderAgenda([sessionB, sessionA], actor),
    ).rejects.toMatchObject({ code: "SESSION_REGISTRATION_REQUIRED" });
    expect(repo.setPositions).not.toHaveBeenCalled();
  });

  it("is a 409 EVENT_ENDED once the event is over", async () => {
    const { service, repo } = setupAgendaService();
    const over = new Date("2026-12-07T08:00:00.000Z");
    repo.listAgenda.mockResolvedValue([
      { ...rowA, eventEndAt: over },
      { ...rowB, eventEndAt: over },
    ]);

    await expect(
      service.reorderAgenda([sessionB, sessionA], actor),
    ).rejects.toMatchObject({ status: 409, code: "EVENT_ENDED" });
    expect(repo.setPositions).not.toHaveBeenCalled();
  });

  it("only ever reads and writes the signed-in user's agenda", async () => {
    const { service, repo } = setupAgendaService();

    await service.reorderAgenda([sessionB, sessionA], actor);

    expect(repo.lockAgenda.mock.calls[0][0]).toBe(userId);
    expect(repo.listAgenda.mock.calls[0][0]).toBe(userId);
  });
});

describe("agendaService.listPlannableSessions", () => {
  it("lists a window from the start of today to the end of the day one month ahead", async () => {
    const { service, repo } = setupAgendaService();

    await service.listPlannableSessions({}, actor);

    expect(repo.listPlannable).toHaveBeenCalledWith(userId, {
      from: new Date("2026-12-06T18:30:00.000Z"),
      to: new Date("2027-01-07T18:30:00.000Z"),
      now: NOW,
      search: undefined,
      limit: 500,
    });
  });

  it("narrows to one day when a date inside the window is asked for", async () => {
    const { service, repo } = setupAgendaService();

    await service.listPlannableSessions({ date: "2026-12-09" }, actor);

    expect(repo.listPlannable.mock.calls[0][1]).toMatchObject({
      from: new Date("2026-12-08T18:30:00.000Z"),
      to: new Date("2026-12-09T18:30:00.000Z"),
    });
  });

  it.each(["2026-12-06", "2027-01-08"])(
    "refuses %s: outside today to one month ahead, and never reaches the database",
    async (date) => {
      const { service, repo } = setupAgendaService();

      await expect(
        service.listPlannableSessions({ date }, actor),
      ).rejects.toMatchObject({ status: 400 });
      expect(repo.listPlannable).not.toHaveBeenCalled();
    },
  );

  it("accepts the first and the last day of the window", async () => {
    const { service } = setupAgendaService();

    await expect(
      service.listPlannableSessions({ date: "2026-12-07" }, actor),
    ).resolves.toEqual([]);
    await expect(
      service.listPlannableSessions({ date: "2027-01-07" }, actor),
    ).resolves.toEqual([]);
  });

  it("passes the search text on, over the whole window (the date is ignored)", async () => {
    const { service, repo } = setupAgendaService();

    await service.listPlannableSessions({ q: "accessible" }, actor);

    expect(repo.listPlannable.mock.calls[0][1]).toMatchObject({
      search: "accessible",
      from: new Date("2026-12-06T18:30:00.000Z"),
    });
  });

  it("says which sessions are already in the agenda, and the person's own seat", async () => {
    const { service, repo } = setupAgendaService();
    repo.listPlannable.mockResolvedValue([
      sessionRow(
        sessionA,
        "2026-12-09T11:30:00.000Z",
        "2026-12-09T12:15:00.000Z",
        {
          inAgenda: false,
          requiresRegistration: true,
          myBooked: true,
          position: null,
          addedAt: null,
        },
      ),
    ]);

    const [session] = await service.listPlannableSessions({}, actor);

    expect(session).toMatchObject({ inAgenda: false, seat: "booked" });
    expect(session).not.toHaveProperty("position");
  });
});
