import {
  PASSWORD_CHANGE_MAX_ATTEMPTS,
  PASSWORD_CHANGE_WINDOW_SECONDS,
} from "../../constants";
import { passwordChangeAttemptStore } from "../password-change-attempt.store";

// Stand-ins for the two Redis pieces the store uses, so the tests need no server.
const mockIncrement = jest
  .fn<Promise<number>, [key: string, ttlSeconds: number]>()
  .mockResolvedValue(1);
const mockRedis = {
  ttl: jest.fn<Promise<number>, [key: string]>().mockResolvedValue(0),
  del: jest.fn<Promise<number>, [key: string]>().mockResolvedValue(1),
};
jest.mock("../../../../core/redis/redis", () => ({
  getRedis: () => mockRedis,
}));
jest.mock("../../../../core/redis/increment-with-expiry", () => ({
  incrementWithExpiry: (key: string, ttlSeconds: number) =>
    mockIncrement(key, ttlSeconds),
}));

const userId = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const key = `rl:password-change:${userId}`;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("passwordChangeAttemptStore.registerAttempt", () => {
  it("counts under one key per account (its own, not the login's), for the 15 minute window", async () => {
    await passwordChangeAttemptStore.registerAttempt(userId);

    expect(mockIncrement).toHaveBeenCalledWith(
      key,
      PASSWORD_CHANGE_WINDOW_SECONDS,
    );
    expect(PASSWORD_CHANGE_WINDOW_SECONDS).toBe(900);
    expect(key).not.toContain("login-fail");
  });

  it("lets attempts 1 to MAX through, and never asks for the TTL", async () => {
    for (let n = 1; n <= PASSWORD_CHANGE_MAX_ATTEMPTS; n++) {
      mockIncrement.mockResolvedValueOnce(n);

      expect(await passwordChangeAttemptStore.registerAttempt(userId)).toEqual({
        locked: false,
      });
    }
    expect(mockRedis.ttl).not.toHaveBeenCalled();
  });

  it("refuses the attempt after MAX and says how long is left of the window", async () => {
    mockIncrement.mockResolvedValueOnce(PASSWORD_CHANGE_MAX_ATTEMPTS + 1);
    mockRedis.ttl.mockResolvedValueOnce(420);

    expect(await passwordChangeAttemptStore.registerAttempt(userId)).toEqual({
      locked: true,
      retryAfterSeconds: 420,
    });
    expect(mockRedis.ttl).toHaveBeenCalledWith(key);
  });

  it.each([-1, -2])(
    "still says at least 1 second when Redis answers TTL %i",
    async (ttl) => {
      mockIncrement.mockResolvedValueOnce(PASSWORD_CHANGE_MAX_ATTEMPTS + 1);
      mockRedis.ttl.mockResolvedValueOnce(ttl);

      expect(await passwordChangeAttemptStore.registerAttempt(userId)).toEqual({
        locked: true,
        retryAfterSeconds: 1,
      });
    },
  );

  it("fails closed: when Redis is down the error comes back, never 'not locked'", async () => {
    mockIncrement.mockRejectedValueOnce(new Error("Redis is down"));

    await expect(
      passwordChangeAttemptStore.registerAttempt(userId),
    ).rejects.toThrow("Redis is down");
  });
});

describe("passwordChangeAttemptStore.clear", () => {
  it("deletes the counter of that account", async () => {
    await passwordChangeAttemptStore.clear(userId);

    expect(mockRedis.del).toHaveBeenCalledWith(key);
  });
});
