import { reportFailure } from "../../../../core/http/report-failure";
import { incrementWithExpiry } from "../../../../core/redis/increment-with-expiry";
import { getRedis } from "../../../../core/redis/redis";
import { pollChangeSignal } from "../poll-change-signal";

jest.mock("../../../../core/redis/increment-with-expiry", () => ({
  incrementWithExpiry: jest.fn(),
}));
jest.mock("../../../../core/redis/redis", () => ({ getRedis: jest.fn() }));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const increment = jest.mocked(incrementWithExpiry);
const redis = { mget: jest.fn() };

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const POLL_A = "33333333-3333-4333-8333-333333333333";
const POLL_B = "44444444-4444-4444-8444-444444444444";

beforeEach(() => {
  jest.clearAllMocks();
  increment.mockResolvedValue(1);
  jest.mocked(getRedis).mockReturnValue(redis as never);
});

describe("bumpPoll / bumpSession", () => {
  it("counts under a key of its own for a poll and for a session, with an expiry", async () => {
    await pollChangeSignal.bumpPoll(POLL_A);
    await pollChangeSignal.bumpSession(SESSION_ID);

    expect(increment).toHaveBeenNthCalledWith(
      1,
      `polls:version:poll:${POLL_A}`,
      expect.any(Number),
    );
    expect(increment).toHaveBeenNthCalledWith(
      2,
      `polls:version:session:${SESSION_ID}`,
      expect.any(Number),
    );
    expect(increment.mock.calls[0]?.[1]).toBeGreaterThan(0);
  });

  it("never throws when Redis is down: it reports and goes on", async () => {
    increment.mockRejectedValue(new Error("redis down"));
    await expect(pollChangeSignal.bumpPoll(POLL_A)).resolves.toBeUndefined();
    await expect(
      pollChangeSignal.bumpSession(SESSION_ID),
    ).resolves.toBeUndefined();
    expect(reportFailure).toHaveBeenCalledTimes(2);
  });
});

describe("read", () => {
  it("reads the session counter and every poll counter in one MGET, as one string", async () => {
    redis.mget.mockResolvedValue(["3", "7", null]);
    const value = await pollChangeSignal.read(SESSION_ID, [POLL_A, POLL_B]);

    expect(redis.mget).toHaveBeenCalledTimes(1);
    expect(redis.mget).toHaveBeenCalledWith(
      `polls:version:session:${SESSION_ID}`,
      `polls:version:poll:${POLL_A}`,
      `polls:version:poll:${POLL_B}`,
    );
    expect(value).toBe("3,7,-"); // a counter that does not exist yet reads as "-"
  });

  it("gives a different string when one counter moves", async () => {
    redis.mget.mockResolvedValueOnce(["1", "1"]);
    const before = await pollChangeSignal.read(SESSION_ID, [POLL_A]);
    redis.mget.mockResolvedValueOnce(["1", "2"]);
    const after = await pollChangeSignal.read(SESSION_ID, [POLL_A]);
    expect(after).not.toBe(before);
  });

  it("returns null (not a guess) when Redis cannot answer", async () => {
    redis.mget.mockRejectedValue(new Error("redis down"));
    await expect(
      pollChangeSignal.read(SESSION_ID, [POLL_A]),
    ).resolves.toBeNull();
  });
});
