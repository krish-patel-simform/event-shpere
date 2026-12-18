import {
  pushDeviceIdParam,
  pushDeviceSchema,
  pushStatusSchema,
  pushSubscribeBody,
} from "../push-subscription.schema";

// Shaped like what a browser gives: a 65-byte key and a 16-byte secret, as unpadded base64url.
const P256DH = `B${"a".repeat(85)}-`; // 87 characters
const AUTH = "Zx_".repeat(7) + "Q"; // 22 characters
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";

const valid = { endpoint: ENDPOINT, keys: { p256dh: P256DH, auth: AUTH } };

describe("pushSubscribeBody", () => {
  it("accepts what a browser sends", () => {
    expect(pushSubscribeBody.parse(valid)).toEqual(valid);
  });

  it("ignores what it does not need (the browser also sends expirationTime) and never trusts a user id", () => {
    const parsed = pushSubscribeBody.parse({
      ...valid,
      expirationTime: null,
      userId: "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f",
    });

    expect(parsed).toEqual(valid);
  });

  it.each([
    ["http (not https)", "http://push.example.test/abc"],
    ["not a URL", "not a url"],
    ["another scheme", "javascript:alert(1)"],
    ["empty", ""],
    ["too long", `https://push.example.test/${"a".repeat(2100)}`],
  ])("refuses an endpoint that is %s", (_name, endpoint) => {
    expect(pushSubscribeBody.safeParse({ ...valid, endpoint }).success).toBe(
      false,
    );
  });

  it("refuses a missing endpoint or missing keys", () => {
    expect(pushSubscribeBody.safeParse({ keys: valid.keys }).success).toBe(
      false,
    );
    expect(pushSubscribeBody.safeParse({ endpoint: ENDPOINT }).success).toBe(
      false,
    );
    expect(
      pushSubscribeBody.safeParse({
        endpoint: ENDPOINT,
        keys: { p256dh: P256DH },
      }).success,
    ).toBe(false);
  });

  it.each([
    ["too short", "a".repeat(86)],
    ["too long", "a".repeat(88)],
    ["padded", `${"a".repeat(86)}=`],
    ["not base64url", `${"a".repeat(86)}!`],
  ])("refuses a p256dh key that is %s", (_name, p256dh) => {
    const result = pushSubscribeBody.safeParse({
      ...valid,
      keys: { ...valid.keys, p256dh },
    });
    expect(result.success).toBe(false);
  });

  it.each([
    ["too short", "a".repeat(21)],
    ["too long", "a".repeat(23)],
    ["not base64url", `${"a".repeat(21)}+`],
  ])("refuses an auth secret that is %s", (_name, auth) => {
    const result = pushSubscribeBody.safeParse({
      ...valid,
      keys: { ...valid.keys, auth },
    });
    expect(result.success).toBe(false);
  });
});

describe("pushDeviceIdParam", () => {
  it("accepts a uuid and refuses anything else", () => {
    expect(
      pushDeviceIdParam.safeParse({
        id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
      }).success,
    ).toBe(true);
    expect(pushDeviceIdParam.safeParse({ id: "1;DROP" }).success).toBe(false);
  });
});

describe("the answers", () => {
  const device = {
    id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
    label: "Chrome on Linux",
    createdAt: "2026-12-18T09:00:00.000Z",
    lastUsedAt: null,
  };

  it("accept a device and a status", () => {
    expect(pushDeviceSchema.parse(device)).toEqual(device);
    expect(
      pushStatusSchema.parse({ configured: true, devices: [device] }),
    ).toEqual({ configured: true, devices: [device] });
  });

  it("drop an endpoint or a key even when the data carries one", () => {
    const parsed = pushDeviceSchema.parse({
      ...device,
      endpoint: ENDPOINT,
      p256dh: P256DH,
      auth: AUTH,
    });

    expect(parsed).toEqual(device);
    expect(JSON.stringify(parsed)).not.toContain("fcm.googleapis.com");
  });
});
