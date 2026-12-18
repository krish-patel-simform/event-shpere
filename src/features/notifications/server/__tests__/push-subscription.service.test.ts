import {
  NotFoundError,
  ServiceUnavailableError,
} from "../../../../core/http/errors";
import type {
  PushDeviceRow,
  PushSubscriptionRepository,
} from "../push-subscription.repository";
import { createPushSubscriptionService } from "../push-subscription.service";

// Empty factories: the DB client, env and the push library are never loaded.
jest.mock("../push-subscription.repository", () => ({}));
jest.mock("../web-push.gateway", () => ({ webPushGateway: {} }));

const userId = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const otherUserId = "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f";
const deviceId = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const actor = { id: userId };

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/device-secret";
const body = {
  endpoint: ENDPOINT,
  keys: { p256dh: "p256dh-secret", auth: "auth-secret" },
};
const CHROME_LINUX =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const row: PushDeviceRow = {
  id: deviceId,
  userAgent: CHROME_LINUX,
  createdAt: new Date("2026-12-18T09:00:00.000Z"),
  lastUsedAt: null,
};

function setup({ configured = true } = {}) {
  const repository = {
    upsertByEndpoint: jest.fn().mockResolvedValue(row),
    findActiveByUser: jest.fn().mockResolvedValue([row]),
    deleteOwn: jest.fn().mockResolvedValue(true),
  } satisfies PushSubscriptionRepository;
  const service = createPushSubscriptionService({
    repository,
    isPushConfigured: () => configured,
  });
  return { repository, service };
}

describe("pushSubscriptionService.status", () => {
  it("answers the person's own devices and that push is configured", async () => {
    const { service, repository } = setup();

    const status = await service.status(actor);

    expect(repository.findActiveByUser).toHaveBeenCalledWith(userId);
    expect(status).toEqual({
      configured: true,
      devices: [
        {
          id: deviceId,
          label: "Chrome on Linux",
          createdAt: "2026-12-18T09:00:00.000Z",
          lastUsedAt: null,
        },
      ],
    });
  });

  it("says not configured, and reads no devices, when the server has no VAPID keys", async () => {
    const { service, repository } = setup({ configured: false });

    expect(await service.status(actor)).toEqual({
      configured: false,
      devices: [],
    });
    expect(repository.findActiveByUser).not.toHaveBeenCalled();
  });

  it("holds no address and no key in what it answers", async () => {
    const { service } = setup();

    const json = JSON.stringify(await service.status(actor));

    expect(json).not.toContain("fcm.googleapis.com");
    expect(json).not.toContain("secret");
  });
});

describe("pushSubscriptionService.subscribe", () => {
  it("saves the device for the signed-in person, from the login and never from the body", async () => {
    const { service, repository } = setup();

    await service.subscribe(body, CHROME_LINUX, actor);

    expect(repository.upsertByEndpoint).toHaveBeenCalledWith({
      userId,
      endpoint: ENDPOINT,
      p256dh: "p256dh-secret",
      auth: "auth-secret",
      userAgent: CHROME_LINUX,
    });
  });

  it("answers the device with its readable name, and nothing secret", async () => {
    const { service } = setup();

    const device = await service.subscribe(body, CHROME_LINUX, actor);

    expect(device).toEqual({
      id: deviceId,
      label: "Chrome on Linux",
      createdAt: "2026-12-18T09:00:00.000Z",
      lastUsedAt: null,
    });
    expect(JSON.stringify(device)).not.toContain("secret");
  });

  it("is safe to repeat: the same address goes through the one upsert each time", async () => {
    const { service, repository } = setup();

    await service.subscribe(body, CHROME_LINUX, actor);
    await service.subscribe(body, CHROME_LINUX, actor);

    expect(repository.upsertByEndpoint).toHaveBeenCalledTimes(2);
    for (const [values] of repository.upsertByEndpoint.mock.calls) {
      expect(values.endpoint).toBe(ENDPOINT);
    }
  });

  it("gives the device to the person who subscribes now (another person used this browser before)", async () => {
    const { service, repository } = setup();

    await service.subscribe(body, CHROME_LINUX, { id: otherUserId });

    expect(repository.upsertByEndpoint).toHaveBeenCalledWith(
      expect.objectContaining({ userId: otherUserId }),
    );
  });

  it("keeps at most 255 characters of the user agent, and null when there is none", async () => {
    const { service, repository } = setup();

    await service.subscribe(body, "x".repeat(1000), actor);
    await service.subscribe(body, null, actor);
    await service.subscribe(body, "", actor);

    const saved = repository.upsertByEndpoint.mock.calls.map(
      ([values]) => values.userAgent,
    );
    expect(saved[0]).toHaveLength(255);
    expect(saved[1]).toBeNull();
    expect(saved[2]).toBeNull();
  });

  it("answers 503 PUSH_NOT_CONFIGURED and saves nothing when the server has no VAPID keys", async () => {
    const { service, repository } = setup({ configured: false });

    const result = service.subscribe(body, CHROME_LINUX, actor);

    await expect(result).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(result).rejects.toMatchObject({ code: "PUSH_NOT_CONFIGURED" });
    expect(repository.upsertByEndpoint).not.toHaveBeenCalled();
  });
});

describe("pushSubscriptionService.remove", () => {
  it("removes the person's own device", async () => {
    const { service, repository } = setup();

    await expect(service.remove(deviceId, actor)).resolves.toBeUndefined();

    expect(repository.deleteOwn).toHaveBeenCalledWith(userId, deviceId);
  });

  it("answers 404 for someone else's device or one that does not exist", async () => {
    const { service, repository } = setup();
    repository.deleteOwn.mockResolvedValue(false);

    await expect(service.remove(deviceId, actor)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
