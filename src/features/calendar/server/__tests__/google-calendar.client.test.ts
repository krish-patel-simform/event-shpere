import {
  GoogleApiError,
  googleCalendarClient,
  isEventGone,
  type GoogleEventBody,
} from "../google-calendar.client";

const body: GoogleEventBody = {
  summary: "Opening keynote",
  start: { dateTime: "2026-12-10T10:00:00.000Z" },
  end: { dateTime: "2026-12-10T11:00:00.000Z" },
  extendedProperties: { private: { eventsphereSessionId: "s1" } },
};

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

const answer = (status: number, json?: unknown) =>
  new Response(json === undefined ? null : JSON.stringify(json), { status });

const lastCall = () => {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, init, headers: init.headers as Record<string, string> };
};

describe("googleCalendarClient.insertEvent", () => {
  it("POSTs the event with the bearer token and returns the id Google gave", async () => {
    fetchMock.mockResolvedValue(answer(200, { id: "g-123", extra: "ignored" }));

    const id = await googleCalendarClient.insertEvent("tok", "primary", body);

    expect(id).toBe("g-123");
    const { url, init, headers } = lastCall();
    expect(url).toBe(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    );
    expect(init.method).toBe("POST");
    expect(headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body as string)).toEqual(body);
  });

  it("encodes the calendar id, so it cannot change the path", async () => {
    fetchMock.mockResolvedValue(answer(200, { id: "g" }));
    await googleCalendarClient.insertEvent("tok", "a/b@group", body);
    expect(lastCall().url).toContain("/calendars/a%2Fb%40group/events");
  });

  it("refuses an answer that has no event id", async () => {
    fetchMock.mockResolvedValue(answer(200, { nope: true }));
    await expect(
      googleCalendarClient.insertEvent("tok", "primary", body),
    ).rejects.toThrow();
  });

  it("throws a GoogleApiError with the status, without the body in its message", async () => {
    fetchMock.mockResolvedValue(answer(403, { error: "secret title echoed" }));

    const error = await googleCalendarClient
      .insertEvent("tok", "primary", body)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GoogleApiError);
    expect((error as GoogleApiError).status).toBe(403);
    expect((error as Error).message).not.toContain("secret");
  });
});

describe("googleCalendarClient.updateEvent", () => {
  it("PUTs to the event's own address", async () => {
    fetchMock.mockResolvedValue(answer(200, { id: "g-123" }));

    await googleCalendarClient.updateEvent("tok", "primary", "g-123", body);

    const { url, init } = lastCall();
    expect(init.method).toBe("PUT");
    expect(url).toBe(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events/g-123",
    );
  });

  it("throws an error that isEventGone recognises when the event was deleted in Google", async () => {
    fetchMock.mockResolvedValue(answer(410));
    const error = await googleCalendarClient
      .updateEvent("tok", "primary", "g-123", body)
      .catch((e: unknown) => e);
    expect(isEventGone(error)).toBe(true);
  });
});

describe("googleCalendarClient.deleteEvent", () => {
  it("DELETEs the event and sends no body", async () => {
    fetchMock.mockResolvedValue(answer(204));

    await googleCalendarClient.deleteEvent("tok", "primary", "g-123");

    const { init, headers } = lastCall();
    expect(init.method).toBe("DELETE");
    expect(init.body).toBeUndefined();
    expect(headers["Content-Type"]).toBeUndefined();
  });

  it.each([404, 410])(
    "counts an event that is already gone (%i) as deleted",
    async (status) => {
      fetchMock.mockResolvedValue(answer(status));
      await expect(
        googleCalendarClient.deleteEvent("tok", "primary", "g-123"),
      ).resolves.toBeUndefined();
    },
  );

  it("still fails for any other error", async () => {
    fetchMock.mockResolvedValue(answer(500));
    await expect(
      googleCalendarClient.deleteEvent("tok", "primary", "g-123"),
    ).rejects.toBeInstanceOf(GoogleApiError);
  });
});

describe("isEventGone", () => {
  it("is true only for a 404 or 410 from Google", () => {
    expect(isEventGone(new GoogleApiError(404, "update"))).toBe(true);
    expect(isEventGone(new GoogleApiError(410, "update"))).toBe(true);
    expect(isEventGone(new GoogleApiError(403, "update"))).toBe(false);
    expect(isEventGone(new Error("x"))).toBe(false);
  });
});
