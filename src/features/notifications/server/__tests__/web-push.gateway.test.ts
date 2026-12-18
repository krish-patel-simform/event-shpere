import { sendNotification } from "web-push";
import { env } from "../../../../config/env";
import {
  classifyPushError,
  PUSH_MAX_PAYLOAD_BYTES,
  webPushGateway,
} from "../web-push.gateway";

// A fake env and a fake library: nothing here reads a real .env or reaches a push service.
// (Jest moves jest.mock above the imports, so the fakes are made inside the mock factories.)
jest.mock("../../../../config/env", () => ({ env: {} }));
jest.mock("web-push", () => ({ sendNotification: jest.fn() }));

const mockEnv = env as {
  NEXT_PUBLIC_VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
};
const mockSend = jest.mocked(sendNotification);

const target = {
  endpoint: "https://push.example.test/device-secret-address",
  p256dh: "p256dh-key",
  auth: "auth-key",
};

/** What the library rejects with when the push service answers with a status. It carries the
 *  device's endpoint, which must never come out of the gateway. */
const pushServiceError = (statusCode: number) =>
  Object.assign(new Error("Received unexpected response code"), {
    name: "WebPushError",
    statusCode,
    endpoint: target.endpoint,
    body: "reply that names the device",
  });

const networkError = (code: string) =>
  Object.assign(new Error("connect failed"), { code });

beforeEach(() => {
  jest.clearAllMocks();
  mockEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "public-key";
  mockEnv.VAPID_PRIVATE_KEY = "private-key";
  mockEnv.VAPID_SUBJECT = "mailto:push@example.test";
  mockSend.mockResolvedValue({ statusCode: 201, body: "", headers: {} });
});

describe("webPushGateway.isConfigured", () => {
  it("is true when the public key, the private key and the subject are set", () => {
    expect(webPushGateway.isConfigured()).toBe(true);
  });

  it.each([
    ["public key", "NEXT_PUBLIC_VAPID_PUBLIC_KEY"],
    ["private key", "VAPID_PRIVATE_KEY"],
    ["subject", "VAPID_SUBJECT"],
  ] as const)("is false when the %s is missing", (_name, key) => {
    mockEnv[key] = undefined;
    expect(webPushGateway.isConfigured()).toBe(false);
  });
});

describe("webPushGateway.sendPushNotification", () => {
  it("sends the payload to the device with the VAPID details and says sent", async () => {
    const result = await webPushGateway.sendPushNotification(
      target,
      '{"title":"Hello"}',
    );

    expect(result).toEqual({ status: "sent" });
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend).toHaveBeenCalledWith(
      {
        endpoint: target.endpoint,
        keys: { p256dh: "p256dh-key", auth: "auth-key" },
      },
      '{"title":"Hello"}',
      {
        vapidDetails: {
          publicKey: "public-key",
          privateKey: "private-key",
          subject: "mailto:push@example.test",
        },
        TTL: 24 * 60 * 60,
        urgency: "normal",
        timeout: 10_000,
      },
    );
  });

  it("passes the time to live and the urgency it is given", async () => {
    await webPushGateway.sendPushNotification(target, "{}", {
      ttlSeconds: 600,
      urgency: "high",
    });

    expect(mockSend.mock.calls[0][2]).toMatchObject({
      TTL: 600,
      urgency: "high",
    });
  });

  it("sends nothing and says not_configured when a VAPID setting is missing", async () => {
    mockEnv.VAPID_PRIVATE_KEY = undefined;

    const result = await webPushGateway.sendPushNotification(target, "{}");

    expect(result).toEqual({ status: "not_configured" });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("refuses a payload over the size limit without sending it", async () => {
    const tooBig = "x".repeat(PUSH_MAX_PAYLOAD_BYTES + 1);

    const result = await webPushGateway.sendPushNotification(target, tooBig);

    expect(result).toEqual({ status: "fatal" });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("counts the size in bytes, not characters (an accent takes two)", async () => {
    const tooBigInBytes = "é".repeat(PUSH_MAX_PAYLOAD_BYTES / 2 + 1);

    const result = await webPushGateway.sendPushNotification(
      target,
      tooBigInBytes,
    );

    expect(result).toEqual({ status: "fatal" });
  });

  it("never throws: a failure becomes a result", async () => {
    mockSend.mockRejectedValue(pushServiceError(410));

    await expect(
      webPushGateway.sendPushNotification(target, "{}"),
    ).resolves.toEqual({ status: "gone" });
  });

  it("returns only the status: nothing from the error (endpoint, reply) comes out", async () => {
    mockSend.mockRejectedValue(pushServiceError(500));

    const result = await webPushGateway.sendPushNotification(target, "{}");

    expect(result).toStrictEqual({ status: "retry", reason: "unavailable" });
    expect(JSON.stringify(result)).not.toContain("push.example.test");
  });
});

describe("classifyPushError", () => {
  it.each([404, 410])("%i means the device is gone", (statusCode) => {
    expect(classifyPushError(pushServiceError(statusCode))).toEqual({
      status: "gone",
    });
  });

  it("429 means slow down: retry, rate limited", () => {
    expect(classifyPushError(pushServiceError(429))).toEqual({
      status: "retry",
      reason: "rate_limited",
    });
  });

  it.each([500, 502, 503])(
    "%i can pass: retry, push service unavailable",
    (statusCode) => {
      expect(classifyPushError(pushServiceError(statusCode))).toEqual({
        status: "retry",
        reason: "unavailable",
      });
    },
  );

  it.each([400, 401, 403, 413])(
    "%i is our request that is wrong: fatal, no retry",
    (statusCode) => {
      expect(classifyPushError(pushServiceError(statusCode))).toEqual({
        status: "fatal",
      });
    },
  );

  it.each(["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT"])(
    "a lost connection (%s) can pass: retry",
    (code) => {
      expect(classifyPushError(networkError(code))).toEqual({
        status: "retry",
        reason: "unavailable",
      });
    },
  );

  it("treats the library's socket timeout as a retry", () => {
    expect(classifyPushError(new Error("Socket timeout"))).toEqual({
      status: "retry",
      reason: "unavailable",
    });
  });

  it("treats any other error (a key the library refuses) as fatal", () => {
    expect(classifyPushError(new Error("Unsupported urgency"))).toEqual({
      status: "fatal",
    });
    expect(classifyPushError("something")).toEqual({ status: "fatal" });
    expect(classifyPushError(null)).toEqual({ status: "fatal" });
  });
});
