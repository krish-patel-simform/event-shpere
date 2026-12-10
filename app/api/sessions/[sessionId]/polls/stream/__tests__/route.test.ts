import { NextRequest } from "next/server";
import { ForbiddenError } from "@/src/core/http";
import { reportFailure } from "@/src/core/http/report-failure";
import { pollChangeSignal, pollService } from "@/src/features/polls/server";
import {
  call,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/polls/server", () => ({
  pollService: { listPolls: jest.fn() },
  pollChangeSignal: { read: jest.fn() },
}));
const service = jest.mocked(pollService);
const signal = jest.mocked(pollChangeSignal);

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
  signal.read.mockReset();
  signal.read.mockResolvedValue("1"); // the counters never move unless a test moves them
});
afterEach(() => jest.useRealTimers());

/** Opens the stream and collects every chunk it sends; `stop` ends the connection like a closing tab. */
async function openStream() {
  const abort = new AbortController();
  const res = await GET(
    new NextRequest(`http://localhost${PATH}`, { signal: abort.signal }),
    { params: Promise.resolve(params) },
  );
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  const pump = (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      chunks.push(decoder.decode(value));
    }
  })();
  return {
    chunks,
    stop: async () => {
      abort.abort();
      await jest.advanceTimersByTimeAsync(1000);
      await reader.cancel();
      await pump;
    },
  };
}

const POLLS_MESSAGE = (polls: unknown[]) =>
  `event: polls\ndata: ${JSON.stringify(polls)}\n\n`;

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

  it("does not read the polls from the database again while no counter moves", async () => {
    const stream = await openStream();
    await jest.advanceTimersByTimeAsync(10_000);
    await stream.stop();

    // The access check, plus ONE read on the first tick (the counters were never read before).
    expect(service.listPolls).toHaveBeenCalledTimes(2);
    expect(signal.read.mock.calls.length).toBeGreaterThanOrEqual(8);
    expect(signal.read).toHaveBeenCalledWith(SESSION_ID, [poll.id]);
    expect(stream.chunks.filter((c) => c.startsWith("event: polls"))).toEqual([
      POLLS_MESSAGE([poll]),
    ]);
    expect(
      stream.chunks.filter((c) => c === ": ping\n\n").length,
    ).toBeGreaterThan(5);
  });

  it("reads and sends the polls again when a counter moves (a new vote)", async () => {
    const changed = { ...poll, results: { ...poll.results, voters: 2 } };
    const stream = await openStream();
    await jest.advanceTimersByTimeAsync(3000); // quiet: counters stay "1"
    expect(service.listPolls).toHaveBeenCalledTimes(2);

    signal.read.mockResolvedValue("2"); // somebody voted
    service.listPolls.mockResolvedValue([changed]);
    await jest.advanceTimersByTimeAsync(1000);
    await jest.advanceTimersByTimeAsync(3000); // and stays "2": no more reads
    await stream.stop();

    expect(service.listPolls).toHaveBeenCalledTimes(3);
    expect(stream.chunks).toContain(POLLS_MESSAGE([changed]));
  });

  it("reads the polls when an open poll's planned closing time passes, though no counter moved", async () => {
    const planned = {
      ...poll,
      closedAt: new Date(Date.now() + 5000).toISOString(),
    };
    const closed = { ...planned, status: "closed" as const };
    service.listPolls.mockResolvedValue([planned]);
    const stream = await openStream();
    await jest.advanceTimersByTimeAsync(3000); // before the time: quiet, counters stay "1"
    const before = service.listPolls.mock.calls.length;

    service.listPolls.mockResolvedValue([closed]); // listPolls closes it and answers closed
    await jest.advanceTimersByTimeAsync(4000); // now past the planned time
    await stream.stop();

    expect(service.listPolls.mock.calls.length).toBeGreaterThan(before);
    expect(stream.chunks).toContain(POLLS_MESSAGE([closed]));
  });

  it("reads the polls again every 20 seconds even when no counter moved", async () => {
    const stream = await openStream();
    await jest.advanceTimersByTimeAsync(25_000);
    await stream.stop();
    // access check + first tick + one safety read
    expect(service.listPolls).toHaveBeenCalledTimes(3);
  });

  it("falls back to reading the polls every 3 seconds while Redis cannot answer", async () => {
    signal.read.mockResolvedValue(null);
    const stream = await openStream();
    await jest.advanceTimersByTimeAsync(10_000);
    await stream.stop();
    // access check + reads at about 3 s, 6 s and 9 s
    expect(service.listPolls.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(service.listPolls.mock.calls.length).toBeLessThanOrEqual(5);
  });

  it("reads again on the next tick when the set of polls changed (a new poll appeared)", async () => {
    const second = { ...poll, id: "55555555-5555-4555-8555-555555555555" };
    const stream = await openStream();
    await jest.advanceTimersByTimeAsync(2000); // settled on [poll], counters "1"
    const before = service.listPolls.mock.calls.length;

    signal.read.mockResolvedValue("2"); // the session counter moved: a poll was opened
    service.listPolls.mockResolvedValue([poll, second]);
    await jest.advanceTimersByTimeAsync(1000); // reads the new list
    await jest.advanceTimersByTimeAsync(1000); // counters of the NEW set are read again
    await jest.advanceTimersByTimeAsync(3000); // then it is quiet
    await stream.stop();

    expect(service.listPolls.mock.calls.length).toBe(before + 2);
    expect(signal.read).toHaveBeenCalledWith(SESSION_ID, [poll.id, second.id]);
    expect(stream.chunks).toContain(POLLS_MESSAGE([poll, second]));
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
      .mockResolvedValueOnce([poll]) // the access check before the stream (sent first)
      .mockRejectedValue(new Error("db down")); // the first read on the next tick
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
