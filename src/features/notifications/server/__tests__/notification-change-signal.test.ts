import { incrementWithExpiry } from "../../../../core/redis/increment-with-expiry";
import { getRedis } from "../../../../core/redis/redis";
import { CHANGE_COUNTER_TTL_SECONDS } from "../../constants";
import { notificationChangeSignal } from "../notification-change-signal";

jest.mock("../../../../core/redis/increment-with-expiry", () => ({
  incrementWithExpiry: jest.fn(),
}));
jest.mock("../../../../core/redis/redis", () => ({ getRedis: jest.fn() }));

const increment = jest.mocked(incrementWithExpiry);
const get = jest.fn();
const USER = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const OTHER = "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f";

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getRedis).mockReturnValue({ get } as never);
});

describe("notificationChangeSignal.bump", () => {
  it("bumps the person's own counter, with an expiry", async () => {
    increment.mockResolvedValue(1);

    await notificationChangeSignal.bump(USER);

    expect(increment).toHaveBeenCalledWith(
      `notifications:version:user:${USER}`,
      CHANGE_COUNTER_TTL_SECONDS,
    );
  });

  it("uses a different counter for each person", async () => {
    increment.mockResolvedValue(1);

    await notificationChangeSignal.bump(USER);
    await notificationChangeSignal.bump(OTHER);

    expect(increment.mock.calls[0][0]).not.toBe(increment.mock.calls[1][0]);
  });

  it("throws when Redis fails, so the worker retries and finally parks the job", async () => {
    increment.mockRejectedValue(new Error("Connection is closed."));

    await expect(notificationChangeSignal.bump(USER)).rejects.toThrow(
      "Connection is closed.",
    );
  });
});

describe("notificationChangeSignal.read", () => {
  it("answers the counter as text", async () => {
    get.mockResolvedValue("7");

    await expect(notificationChangeSignal.read(USER)).resolves.toBe("7");
    expect(get).toHaveBeenCalledWith(`notifications:version:user:${USER}`);
  });

  it("answers '-' for a counter that does not exist yet", async () => {
    get.mockResolvedValue(null);

    await expect(notificationChangeSignal.read(USER)).resolves.toBe("-");
  });

  it("answers null, never throws, when Redis cannot answer", async () => {
    get.mockRejectedValue(new Error("down"));

    await expect(notificationChangeSignal.read(USER)).resolves.toBeNull();
  });
});
