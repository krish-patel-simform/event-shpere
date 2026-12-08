import type {
  AgendaRepository,
  AgendaSessionContext,
  AgendaSessionRow,
} from "../server/agenda.repository";
import { createAgendaService } from "../server/agenda.service";

// Shared by the agenda server tests. A test file must still call
// jest.mock("../agenda.repository", () => ({})) before importing this, so the database client is
// never loaded.

export const userId = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
export const actor = { id: userId };

export const sessionA = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
export const sessionB = "7b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e";
export const sessionC = "8c3d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e6f";
export const sessionD = "9d4e5f6a-7b8c-4d9e-9f0a-2b3c4d5e6f7a";
export const eventId = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";

/** The "now" of every service test, so nothing depends on the real clock. */
export const NOW = new Date("2026-12-07T09:00:00.000Z");

/** A scheduled session of a published event that ends in two days: a plain, plannable one. */
export function sessionRow(
  sessionId: string,
  startIso: string,
  endIso: string,
  extra: Partial<AgendaSessionRow> = {},
): AgendaSessionRow {
  return {
    sessionId,
    eventId,
    eventSlug: "product-summit",
    eventTitle: "Product Engineering Summit",
    eventStatus: "published",
    eventEndAt: new Date("2026-12-11T23:59:00.000Z"),
    title: `Session ${sessionId.slice(0, 4)}`,
    type: "talk",
    mode: "in_person",
    sessionStatus: "scheduled",
    startAt: new Date(startIso),
    endAt: new Date(endIso),
    requiresRegistration: false,
    hallName: "Hall A",
    hallCapacity: 100,
    bookedCount: 0,
    // An agenda row is one the person holds a seat in: only those can be planned.
    myBooked: true,
    eventRegistered: true,
    inAgenda: true,
    position: null,
    addedAt: new Date("2026-12-05T10:00:00.000Z"),
    speakers: ["Meera Joshi"],
    ...extra,
  };
}

/** Two sessions that overlap (11:30–12:15 and 11:30–12:30) and one that does not (14:00–15:00). */
export const rowA = sessionRow(
  sessionA,
  "2026-12-09T11:30:00.000Z",
  "2026-12-09T12:15:00.000Z",
);
export const rowB = sessionRow(
  sessionB,
  "2026-12-09T11:30:00.000Z",
  "2026-12-09T12:30:00.000Z",
);
export const rowC = sessionRow(
  sessionC,
  "2026-12-09T14:00:00.000Z",
  "2026-12-09T15:00:00.000Z",
);

/** What the add rules read: a scheduled session of a published event, still to come. */
export const context: AgendaSessionContext = {
  sessionId: sessionA,
  sessionStatus: "scheduled",
  startAt: new Date("2026-12-09T11:30:00.000Z"),
  endAt: new Date("2026-12-09T12:15:00.000Z"),
  eventStatus: "published",
  eventEndAt: new Date("2026-12-11T23:59:00.000Z"),
  sessionBooked: true,
};

export function setupAgendaService() {
  const tx = { tx: true } as never;
  const repo = {
    transaction: jest.fn(async (work: (t: never) => Promise<unknown>) =>
      work(tx),
    ),
    listAgendaBetween: jest.fn().mockResolvedValue([]),
    listAgenda: jest.fn().mockResolvedValue([rowA, rowB, rowC]),
    findAgendaItem: jest.fn().mockResolvedValue(rowA),
    findSessionContext: jest.fn().mockResolvedValue(context),
    insertItem: jest.fn().mockResolvedValue(true),
    deleteItem: jest.fn().mockResolvedValue(true),
    deleteItemsOfEvent: jest.fn().mockResolvedValue(0),
    lockAgenda: jest.fn().mockResolvedValue(undefined),
    setPositions: jest.fn().mockResolvedValue(undefined),
    listPlannable: jest.fn().mockResolvedValue([]),
  };
  const service = createAgendaService({
    repository: repo as unknown as AgendaRepository,
    now: () => NOW,
  });
  return { service, repo, tx };
}
