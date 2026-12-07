import {
  addToAgendaBody,
  agendaDateQuery,
  agendaSessionParam,
  dateKeySchema,
  MAX_REORDER_SESSIONS,
  plannableSessionsQuery,
  reorderAgendaBody,
} from "../agenda.schemas";

const A = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const B = "7b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e";

describe("dateKeySchema", () => {
  it("accepts a real day and refuses anything else", () => {
    expect(dateKeySchema.safeParse("2026-12-09").success).toBe(true);
    expect(dateKeySchema.safeParse("2026-02-31").success).toBe(false);
    expect(dateKeySchema.safeParse("2026-2-3").success).toBe(false);
    expect(dateKeySchema.safeParse("tomorrow").success).toBe(false);
    expect(dateKeySchema.safeParse("2026-12-09T10:00:00Z").success).toBe(false);
  });
});

describe("request schemas", () => {
  it("takes a date for one day, or none for the whole agenda", () => {
    expect(agendaDateQuery.safeParse({}).success).toBe(true);
    expect(agendaDateQuery.safeParse({ date: "2026-12-09" }).success).toBe(
      true,
    );
    expect(agendaDateQuery.safeParse({ date: "2026-02-31" }).success).toBe(
      false,
    );
  });

  it("checks the session id is a uuid, in the URL and in the body", () => {
    expect(agendaSessionParam.safeParse({ sessionId: "nope" }).success).toBe(
      false,
    );
    expect(addToAgendaBody.safeParse({ sessionId: "nope" }).success).toBe(
      false,
    );
    expect(addToAgendaBody.safeParse({ sessionId: A }).success).toBe(true);
  });

  it("refuses extra fields in the add body: no userId, no position", () => {
    expect(addToAgendaBody.safeParse({ sessionId: A, userId: B }).success).toBe(
      false,
    );
    expect(
      addToAgendaBody.safeParse({ sessionId: A, position: 1 }).success,
    ).toBe(false);
  });
});

describe("reorderAgendaBody", () => {
  it("takes two or more different session ids", () => {
    expect(reorderAgendaBody.safeParse({ sessionIds: [A, B] }).success).toBe(
      true,
    );
    expect(reorderAgendaBody.safeParse({ sessionIds: [A] }).success).toBe(
      false,
    );
    expect(reorderAgendaBody.safeParse({ sessionIds: [] }).success).toBe(false);
  });

  it("refuses the same session twice", () => {
    const result = reorderAgendaBody.safeParse({ sessionIds: [A, A] });
    expect(result.success).toBe(false);
  });

  it("refuses a position or any extra field: the server assigns positions", () => {
    expect(
      reorderAgendaBody.safeParse({ sessionIds: [A, B], positions: [1, 2] })
        .success,
    ).toBe(false);
  });

  it("refuses more sessions than a clash can have", () => {
    const many = Array.from(
      { length: MAX_REORDER_SESSIONS + 1 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    expect(reorderAgendaBody.safeParse({ sessionIds: many }).success).toBe(
      false,
    );
  });
});

describe("plannableSessionsQuery", () => {
  it("allows no query, a date, or a search", () => {
    expect(plannableSessionsQuery.safeParse({}).success).toBe(true);
    expect(
      plannableSessionsQuery.safeParse({ date: "2026-12-09" }).success,
    ).toBe(true);
    expect(plannableSessionsQuery.safeParse({ q: "accessible" }).success).toBe(
      true,
    );
  });

  it("refuses a date and a search together", () => {
    expect(
      plannableSessionsQuery.safeParse({ date: "2026-12-09", q: "a" }).success,
    ).toBe(false);
  });

  it("trims the search and refuses an empty or very long one", () => {
    expect(plannableSessionsQuery.parse({ q: "  ab  " }).q).toBe("ab");
    expect(plannableSessionsQuery.safeParse({ q: "   " }).success).toBe(false);
    expect(
      plannableSessionsQuery.safeParse({ q: "x".repeat(101) }).success,
    ).toBe(false);
  });
});
