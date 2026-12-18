import { reportFailure } from "@/src/core/http/report-failure";
import {
  notificationStreamEventSchema,
  type NotificationDto,
} from "@/src/features/notifications";
import {
  notificationChangeSignal,
  notificationService,
} from "@/src/features/notifications/server";
import {
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

// Short times, so a whole stream (which ends itself) takes a quarter of a second in a test.
jest.mock("@/src/features/notifications/server", () => ({
  notificationService: { streamStart: jest.fn(), streamNext: jest.fn() },
  notificationChangeSignal: { read: jest.fn() },
  STREAM_CHECK_EVERY_MS: 10,
  STREAM_MAX_MS: 250,
  STREAM_SAFETY_REFRESH_MS: 60_000,
}));
jest.mock("@/src/core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const service = jest.mocked(notificationService);
const signal = jest.mocked(notificationChangeSignal);

const PATH = "/api/me/notifications/stream";
const FIRST = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const SECOND = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02";

const dto = (id: string): NotificationDto => ({
  id,
  type: "registration_confirmed",
  title: "You're registered for Cloud Native Day.",
  body: "",
  createdAt: "2026-12-17T09:00:00.000Z",
  readAt: null,
  isUrgent: false,
  action: { label: "View ticket", href: "/my-tickets" },
});

const nothingNew = { items: [], unreadCount: 0, cursor: FIRST, hasMore: false };

/** Reads the whole stream until the server ends it. */
async function readAll(res: Response): Promise<string> {
  return res.text();
}

/** The `notification` events of a stream, parsed. */
function eventsOf(text: string) {
  return text
    .split("\n\n")
    .filter((block) => block.includes("event: notification"))
    .map((block) => {
      const id = /^id: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      return { id, data: JSON.parse(data ?? "null") as unknown };
    });
}

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.streamStart.mockResolvedValue(FIRST);
  service.streamNext.mockResolvedValue(nothingNew);
  signal.read.mockResolvedValue("-"); // the doorbell has never rung
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/notifications/stream: who may open it", () => {
  it("answers a guest 401, before any stream starts", async () => {
    signInAs(null);

    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.streamStart).not.toHaveBeenCalled();
  });

  it("answers someone without NOTIFICATION_VIEW 403", async () => {
    signInAs(userWith([]));

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.streamStart).not.toHaveBeenCalled();
  });

  it("answers 429 when the caller is over the rate limit", async () => {
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
  });
});

describe("GET /api/me/notifications/stream: the stream", () => {
  it("is an event stream that nothing may cache or buffer", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe(
      "text/event-stream; charset=utf-8",
    );
    expect(res.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    await readAll(res);
  });

  it("starts with the retry delay and the id it continues after", async () => {
    const text = await readAll(await call(GET, "GET", PATH));

    expect(text.startsWith("retry: 3000\n\n")).toBe(true);
    expect(text).toContain(`id: ${FIRST}\n\n`);
  });

  it("sends no starting id to a person who has no notifications yet", async () => {
    service.streamStart.mockResolvedValue(null);

    const text = await readAll(await call(GET, "GET", PATH));

    expect(text).not.toMatch(/^id:/m);
  });

  it("works for the signed-in user only: nothing in the request can name someone else", async () => {
    await readAll(
      await call(GET, "GET", PATH, {
        query: "?userId=9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f",
      }),
    );

    expect(service.streamStart).toHaveBeenCalledWith(users.user, undefined);
    expect(signal.read).toHaveBeenCalledWith(users.user.id);
  });

  it("ends itself before the platform would cut the function, ending the response cleanly", async () => {
    const started = Date.now();

    await readAll(await call(GET, "GET", PATH));

    expect(Date.now() - started).toBeGreaterThanOrEqual(240);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});

describe("GET /api/me/notifications/stream: resuming", () => {
  it("continues after the Last-Event-ID the browser sends", async () => {
    await readAll(
      await call(GET, "GET", PATH, { headers: { "last-event-id": SECOND } }),
    );

    expect(service.streamStart).toHaveBeenCalledWith(users.user, SECOND);
  });

  it.each(["abc", "123", "1; DROP TABLE notifications", ""])(
    "ignores a Last-Event-ID that is not a uuid (%j)",
    async (value) => {
      await readAll(
        await call(GET, "GET", PATH, { headers: { "last-event-id": value } }),
      );

      expect(service.streamStart).toHaveBeenCalledWith(users.user, undefined);
    },
  );
});

describe("GET /api/me/notifications/stream: the doorbell", () => {
  it("does not read Postgres while the doorbell is quiet, and keeps the connection alive", async () => {
    const text = await readAll(await call(GET, "GET", PATH));

    expect(service.streamNext).not.toHaveBeenCalled();
    expect(text).toContain(": ping\n\n");
  });

  it("reads what is new, and sends it as a validated event, when the doorbell rings", async () => {
    signal.read
      .mockResolvedValueOnce("-") // the baseline, before the first read of Postgres
      .mockResolvedValue("1"); // then the worker rang it
    service.streamNext.mockResolvedValue({
      items: [dto(SECOND)],
      unreadCount: 4,
      cursor: SECOND,
      hasMore: false,
    });

    const text = await readAll(await call(GET, "GET", PATH));

    const [event] = eventsOf(text);
    expect(event.id).toBe(SECOND);
    const parsed = notificationStreamEventSchema.parse(event.data);
    expect(parsed.notification.id).toBe(SECOND);
    expect(parsed.unreadCount).toBe(4);
    // Read from the cursor the stream started at, for the signed-in user only.
    expect(service.streamNext).toHaveBeenCalledWith(users.user, FIRST);
  });

  it("reads Postgres once per ring, not once per check", async () => {
    signal.read.mockResolvedValueOnce("-").mockResolvedValue("1");

    await readAll(await call(GET, "GET", PATH));

    expect(service.streamNext).toHaveBeenCalledTimes(1);
  });

  it("continues after the last notification it sent on the next ring", async () => {
    let value = 0;
    signal.read.mockImplementation(async () => String(Math.floor(value++ / 8)));
    service.streamNext
      .mockResolvedValueOnce({
        items: [dto(SECOND)],
        unreadCount: 1,
        cursor: SECOND,
        hasMore: false,
      })
      .mockResolvedValue({ ...nothingNew, cursor: SECOND });

    await readAll(await call(GET, "GET", PATH));

    expect(service.streamNext.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(service.streamNext.mock.calls[0][1]).toBe(FIRST);
    expect(service.streamNext.mock.calls[1][1]).toBe(SECOND);
  });

  it("reads again at once when the batch was full, without waiting for another ring", async () => {
    signal.read.mockResolvedValueOnce("-").mockResolvedValue("1");
    service.streamNext
      .mockResolvedValueOnce({
        items: [dto(SECOND)],
        unreadCount: 1,
        cursor: SECOND,
        hasMore: true,
      })
      .mockResolvedValue({ ...nothingNew, cursor: SECOND });

    await readAll(await call(GET, "GET", PATH));

    expect(service.streamNext.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("reads Postgres on every check while Redis cannot answer (never assumes nothing changed)", async () => {
    signal.read.mockResolvedValue(null);

    await readAll(await call(GET, "GET", PATH));

    expect(service.streamNext.mock.calls.length).toBeGreaterThan(3);
  });
});

describe("GET /api/me/notifications/stream: when something goes wrong", () => {
  it("reports a failure without data and ends the stream cleanly, so the browser reconnects", async () => {
    signal.read.mockResolvedValueOnce("-").mockResolvedValue("1");
    service.streamNext.mockRejectedValue(new Error("database down"));

    const text = await readAll(await call(GET, "GET", PATH));

    expect(text.startsWith("retry: 3000")).toBe(true);
    expect(reportFailure).toHaveBeenCalledTimes(1);
    expect(jest.mocked(reportFailure).mock.calls[0][0]).toContain(
      "live stream",
    );
  });

  it("stops reading as soon as the browser closes the connection", async () => {
    signal.read.mockResolvedValue(null); // reads Postgres on every check
    const res = await call(GET, "GET", PATH);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    await reader.read(); // the first chunk

    await reader.cancel();
    const callsAtClose = service.streamNext.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(service.streamNext.mock.calls.length).toBeLessThanOrEqual(
      callsAtClose + 1,
    );
  });
});
