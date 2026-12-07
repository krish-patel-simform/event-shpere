import { NextRequest } from "next/server";
import { ForbiddenError } from "@/src/core/http";
import { reportFailure } from "@/src/core/http/report-failure";
import { pollService } from "@/src/features/polls/server";
import {
  call,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/polls/server", () => ({
  pollService: { listPolls: jest.fn() },
}));
const service = jest.mocked(pollService);

jest.mock("@/src/core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const PATH = `/api/sessions/${SESSION_ID}/polls/stream`;
const params = { sessionId: SESSION_ID };

const poll = {
  id: "33333333-3333-4333-8333-333333333333",
  sessionId: SESSION_ID,
  question: "Favourite?",
  type: "single_choice" as const,
  status: "open" as const,
  showResults: true,
  openedAt: "2026-12-03T10:00:00.000Z",
  closedAt: null,
  createdAt: "2026-12-03T09:00:00.000Z",
  options: [
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", label: "A", sortOrder: 0 },
  ],
  myVote: [],
  results: {
    voters: 1,
    options: [
      {
        optionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        label: "A",
        votes: 1,
        percent: 100,
      },
    ],
  },
};

beforeEach(() => {
  jest.useFakeTimers();
  resetRouteMocks();
  jest.mocked(reportFailure).mockClear();
  signInAs(users.user);
  service.listPolls.mockResolvedValue([poll]);
});
afterEach(() => jest.useRealTimers());

/** Reads chunks until `count` have arrived, then ends the connection like a closing tab. */
async function readChunks(
  res: Response,
  abort: AbortController,
  count: number,
) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  while (chunks.length < count) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(decoder.decode(value));
    // Let the loop's 3-second wait pass so it can send the next message.
    await jest.advanceTimersByTimeAsync(3000);
  }
  abort.abort();
  await jest.advanceTimersByTimeAsync(3000);
  await reader.cancel();
  return chunks;
}

describe("GET /api/sessions/[sessionId]/polls/stream", () => {
  it("opens an event stream with the polls first, then a ping while nothing changes", async () => {
    const abort = new AbortController();
    const res = await GET(
      new NextRequest(`http://localhost${PATH}`, { signal: abort.signal }),
      { params: Promise.resolve(params) },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("cache-control")).toContain("no-transform");

    const chunks = await readChunks(res, abort, 3);
    expect(chunks[0]).toBe("retry: 3000\n\n");
    expect(chunks[1]).toBe(`event: polls\ndata: ${JSON.stringify([poll])}\n\n`);
    expect(chunks[2]).toBe(": ping\n\n");
  });

  it("sends the polls again when something changed (a new vote)", async () => {
    const changed = {
      ...poll,
      results: { ...poll.results, voters: 2 },
    };
    service.listPolls
      .mockResolvedValueOnce([poll]) // the access check before the stream
      .mockResolvedValueOnce([poll]) // first message
      .mockResolvedValue([changed]); // next check
    const abort = new AbortController();
    const res = await GET(
      new NextRequest(`http://localhost${PATH}`, { signal: abort.signal }),
      { params: Promise.resolve(params) },
    );

    const chunks = await readChunks(res, abort, 3);
    expect(chunks[2]).toBe(
      `event: polls\ndata: ${JSON.stringify([changed])}\n\n`,
    );
  });

  it("refuses a guest (401) and a person who is not registered (403, not a stream)", async () => {
    signInAs(null);
    const guest = await call(GET, "GET", PATH, { params });
    expect(guest.status).toBe(401);

    signInAs(users.user);
    service.listPolls.mockRejectedValueOnce(
      new ForbiddenError("Register", "REGISTRATION_REQUIRED"),
    );
    const res = await call(GET, "GET", PATH, { params });
    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).not.toContain("text/event-stream");
  });

  /** Reads the stream until the server ends it; fails the test if it never does. */
  async function readUntilEnd(res: Response) {
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const chunks: string[] = [];
    for (let i = 0; i < 20; i++) {
      const { value, done } = await reader.read();
      if (done) return { chunks, ended: true };
      chunks.push(decoder.decode(value));
      await jest.advanceTimersByTimeAsync(3000);
    }
    await reader.cancel();
    return { chunks, ended: false };
  }

  it("reports an unexpected failure mid-stream and ends the stream cleanly", async () => {
    service.listPolls
      .mockResolvedValueOnce([poll]) // the access check before the stream
      .mockResolvedValueOnce([poll]) // first message
      .mockRejectedValue(new Error("db down")); // next check
    const res = await GET(new NextRequest(`http://localhost${PATH}`), {
      params: Promise.resolve(params),
    });

    const { chunks, ended } = await readUntilEnd(res);
    expect(ended).toBe(true);
    expect(chunks[1]).toBe(`event: polls\ndata: ${JSON.stringify([poll])}\n\n`);
    expect(reportFailure).toHaveBeenCalledTimes(1);
  });

  it("ends quietly, without a report, when access is taken away mid-stream", async () => {
    service.listPolls
      .mockResolvedValueOnce([poll]) // the access check before the stream
      .mockRejectedValue(
        new ForbiddenError("Register", "REGISTRATION_REQUIRED"),
      ); // the seat was cancelled
    const res = await GET(new NextRequest(`http://localhost${PATH}`), {
      params: Promise.resolve(params),
    });

    const { ended } = await readUntilEnd(res);
    expect(ended).toBe(true);
    expect(reportFailure).not.toHaveBeenCalled();
  });

  it("stops reading the polls as soon as the browser disconnects", async () => {
    const abort = new AbortController();
    const res = await GET(
      new NextRequest(`http://localhost${PATH}`, { signal: abort.signal }),
      { params: Promise.resolve(params) },
    );
    const reader = res.body!.getReader();
    await reader.read(); // retry line
    await reader.read(); // first polls message
    const callsBefore = service.listPolls.mock.calls.length;

    abort.abort(); // the wait ends now, not after 3 seconds
    await jest.advanceTimersByTimeAsync(0);
    expect(jest.getTimerCount()).toBe(0); // the 3 s wait was cut short, not left running
    await jest.advanceTimersByTimeAsync(10_000);

    expect(service.listPolls.mock.calls.length).toBe(callsBefore);
    await reader.cancel();
  });

  it("rejects a malformed session id (400)", async () => {
    const res = await call(GET, "GET", PATH, { params: { sessionId: "x" } });
    expect(res.status).toBe(400);
    expect(service.listPolls).not.toHaveBeenCalled();
  });
});
