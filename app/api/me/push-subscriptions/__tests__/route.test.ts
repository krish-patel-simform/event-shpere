import { NotFoundError, ServiceUnavailableError } from "@/src/core/http";
import type { PushDeviceDto } from "@/src/features/notifications";
import { pushSubscriptionService } from "@/src/features/notifications/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../__fixtures__/route-test";
import { GET, POST } from "../route";

jest.mock("@/src/features/notifications/server", () => ({
  pushSubscriptionService: { status: jest.fn(), subscribe: jest.fn() },
}));
const service = jest.mocked(pushSubscriptionService);

const PATH = "/api/me/push-subscriptions";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/device-secret";
const P256DH = `B${"a".repeat(85)}-`; // 87 characters
const AUTH = "Zx_".repeat(7) + "Q"; // 22 characters
const validBody = { endpoint: ENDPOINT, keys: { p256dh: P256DH, auth: AUTH } };

const device: PushDeviceDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
  label: "Chrome on Linux",
  createdAt: "2026-12-18T09:00:00.000Z",
  lastUsedAt: null,
};

const post = (payload: unknown, headers?: Record<string, string>) =>
  call(POST, "POST", PATH, { body: payload, headers });

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.status.mockResolvedValue({ configured: true, devices: [device] });
  service.subscribe.mockResolvedValue(device);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/push-subscriptions", () => {
  it("answers a guest 401", async () => {
    signInAs(null);

    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.status).not.toHaveBeenCalled();
  });

  it("answers someone without NOTIFICATION_VIEW 403", async () => {
    signInAs(userWith([]));

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.status).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer", "admin"] as const)(
    "answers a %s their own devices, never cached",
    async (role) => {
      signInAs(users[role]);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({
        data: { configured: true, devices: [device] },
      });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(service.status).toHaveBeenCalledWith(users[role]);
    },
  );

  it("answers 500, not a bad body, when the service answers something that breaks the schema", async () => {
    service.status.mockResolvedValue({
      configured: true,
      devices: [{ ...device, id: "not-a-uuid" }],
    });

    expect((await call(GET, "GET", PATH)).status).toBe(500);
  });

  it("answers 429 when the caller is over the rate limit", async () => {
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.status).not.toHaveBeenCalled();
  });
});

describe("POST /api/me/push-subscriptions", () => {
  it("answers a guest 401", async () => {
    signInAs(null);

    expect((await post(validBody)).status).toBe(401);
    expect(service.subscribe).not.toHaveBeenCalled();
  });

  it("answers someone without NOTIFICATION_VIEW 403", async () => {
    signInAs(userWith([]));

    expect((await post(validBody)).status).toBe(403);
    expect(service.subscribe).not.toHaveBeenCalled();
  });

  it("saves the device for the signed-in user and answers it, without the address or the keys", async () => {
    const res = await post(validBody, { "user-agent": "TestBrowser/1.0" });

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const json = await body(res);
    expect(json).toEqual({ data: device });
    expect(JSON.stringify(json)).not.toContain("fcm.googleapis.com");
    expect(service.subscribe).toHaveBeenCalledWith(
      validBody,
      "TestBrowser/1.0",
      users.user,
    );
  });

  it("never takes the user from the body: a userId in it is ignored", async () => {
    await post({ ...validBody, userId: users.admin.id });

    const [saved, , actor] = service.subscribe.mock.calls[0];
    expect(saved).not.toHaveProperty("userId");
    expect(actor).toBe(users.user);
  });

  it("answers 503 PUSH_NOT_CONFIGURED when the server has no VAPID keys", async () => {
    service.subscribe.mockRejectedValue(
      new ServiceUnavailableError(
        "PUSH_NOT_CONFIGURED",
        "Push notifications are not set up on this server",
      ),
    );

    const res = await post(validBody);

    expect(res.status).toBe(503);
    expect((await body(res)).error?.code).toBe("PUSH_NOT_CONFIGURED");
  });

  it.each([
    ["no body at all", {}],
    ["an http endpoint", { ...validBody, endpoint: "http://push.example/x" }],
    ["a text endpoint", { ...validBody, endpoint: "somewhere" }],
    ["no keys", { endpoint: ENDPOINT }],
    ["a short p256dh", { ...validBody, keys: { p256dh: "short", auth: AUTH } }],
    ["a short auth", { ...validBody, keys: { p256dh: P256DH, auth: "short" } }],
  ])(
    "answers 400 for %s, before the service is asked",
    async (_name, payload) => {
      const res = await post(payload);

      expect(res.status).toBe(400);
      expect(service.subscribe).not.toHaveBeenCalled();
    },
  );

  it("answers 429 when the caller is over the rate limit", async () => {
    rateLimited();

    expect((await post(validBody)).status).toBe(429);
    expect(service.subscribe).not.toHaveBeenCalled();
  });

  it("does not hide a not-found from the service as a success", async () => {
    service.subscribe.mockRejectedValue(new NotFoundError("gone"));

    expect((await post(validBody)).status).toBe(404);
  });
});
