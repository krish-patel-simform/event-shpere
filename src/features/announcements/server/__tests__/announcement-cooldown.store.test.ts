import { getRedis } from "../../../../core/redis/redis";
import { ANNOUNCEMENT_COOLDOWN_SECONDS } from "../../constants";
import { announcementCooldownStore } from "../announcement-cooldown.store";

jest.mock("../../../../core/redis/redis", () => ({ getRedis: jest.fn() }));
const set = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getRedis).mockReturnValue({ set } as never);
});

describe("announcementCooldownStore.claim", () => {
  it("is true when the key was free, and starts the cooldown with SET NX EX", async () => {
    set.mockResolvedValue("OK");

    await expect(announcementCooldownStore.claim("event-1")).resolves.toBe(
      true,
    );

    expect(set).toHaveBeenCalledWith(
      "announcement:cooldown:event-1",
      "1",
      "EX",
      ANNOUNCEMENT_COOLDOWN_SECONDS,
      "NX",
    );
  });

  it("is false while the cooldown of that event runs (Redis answers null)", async () => {
    set.mockResolvedValue(null);

    await expect(announcementCooldownStore.claim("event-1")).resolves.toBe(
      false,
    );
  });

  it("keeps one cooldown per event", async () => {
    set.mockResolvedValue("OK");

    await announcementCooldownStore.claim("event-1");
    await announcementCooldownStore.claim("event-2");

    expect(set.mock.calls.map(([key]) => key)).toEqual([
      "announcement:cooldown:event-1",
      "announcement:cooldown:event-2",
    ]);
  });

  it("lets a Redis failure through, so a send is never allowed unchecked", async () => {
    set.mockRejectedValue(new Error("Connection is closed."));

    await expect(announcementCooldownStore.claim("event-1")).rejects.toThrow(
      "Connection is closed.",
    );
  });
});
