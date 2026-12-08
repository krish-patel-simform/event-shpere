import type { AgendaItemDto } from "@/src/features/agenda";

// A valid agenda item for the agenda route tests (the service is faked, so these are what it "answers").

export const SESSION_A = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
export const SESSION_B = "7b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e";

export const agendaItem: AgendaItemDto = {
  id: SESSION_A,
  eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  eventSlug: "product-summit",
  eventTitle: "Product Engineering Summit",
  title: "Designing Accessible Data Tables",
  type: "talk",
  mode: "in_person",
  startsAt: "2026-12-09T11:30:00.000Z",
  endsAt: "2026-12-09T12:15:00.000Z",
  hall: "Hall A",
  speakers: ["Meera Joshi"],
  seat: "none",
  capacity: 100,
  cancelled: false,
  eventRegistered: true,
  eventEnded: false,
  position: null,
  addedAt: "2026-12-05T10:00:00.000Z",
};
