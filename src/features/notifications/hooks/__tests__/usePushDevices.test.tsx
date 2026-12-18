/** @jest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { createQueryWrapper } from "@/src/core/testing/query-client";
import {
  clearStoredDeviceId,
  readStoredDeviceId,
  removeBrowserSubscription,
  storeDeviceId,
  subscribeThisBrowser,
} from "@/src/core/pwa/push-device";
import { pushApiService } from "../../api/push-api.service";
import type { PushDeviceDto } from "../../schemas/push-subscription.schema";
import { useEnablePush } from "../useEnablePush";
import { useRemovePushDevice } from "../useRemovePushDevice";

jest.mock("@/src/core/pwa/push-device", () => ({
  subscribeThisBrowser: jest.fn(),
  storeDeviceId: jest.fn(),
  readStoredDeviceId: jest.fn(),
  clearStoredDeviceId: jest.fn(),
  removeBrowserSubscription: jest.fn(),
}));
jest.mock("../../api/push-api.service", () => ({
  pushApiService: { subscribe: jest.fn(), remove: jest.fn() },
}));

const browser = {
  subscribe: jest.mocked(subscribeThisBrowser),
  store: jest.mocked(storeDeviceId),
  readId: jest.mocked(readStoredDeviceId),
  clearId: jest.mocked(clearStoredDeviceId),
  unsubscribe: jest.mocked(removeBrowserSubscription),
};
const api = jest.mocked(pushApiService);

const device: PushDeviceDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
  label: "Chrome on Linux",
  createdAt: "2026-12-18T09:00:00.000Z",
  lastUsedAt: null,
};
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  keys: { p256dh: "p256dh-key", auth: "auth-key" },
};

const originalKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "public-key";
  browser.unsubscribe.mockResolvedValue(undefined);
  browser.readId.mockReturnValue(null);
});
afterAll(() => {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = originalKey;
});

describe("useEnablePush", () => {
  const run = () => {
    const { result } = renderHook(() => useEnablePush(), {
      wrapper: createQueryWrapper(),
    });
    return { result, mutate: () => act(() => result.current.mutateAsync()) };
  };

  it("subscribes the browser, sends the subscription to the API and remembers the device", async () => {
    browser.subscribe.mockResolvedValue({ status: "subscribed", subscription });
    api.subscribe.mockResolvedValue(device);

    const { mutate } = run();
    const result = await mutate();

    expect(browser.subscribe).toHaveBeenCalledWith("public-key");
    expect(api.subscribe).toHaveBeenCalledWith(subscription);
    expect(browser.store).toHaveBeenCalledWith(device.id);
    expect(result).toEqual({ status: "enabled", device });
  });

  it.each(["denied", "dismissed", "no-worker", "unsupported"] as const)(
    "answers %s, and tells the server nothing, when the browser does not subscribe",
    async (status) => {
      browser.subscribe.mockResolvedValue({ status });

      const { mutate } = run();

      expect(await mutate()).toEqual({ status });
      expect(api.subscribe).not.toHaveBeenCalled();
      expect(browser.store).not.toHaveBeenCalled();
    },
  );

  it("answers not-configured, and does not even ask permission, when the build has no public key", async () => {
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

    const { mutate } = run();

    expect(await mutate()).toEqual({ status: "not-configured" });
    expect(browser.subscribe).not.toHaveBeenCalled();
  });

  it("is an error, and remembers nothing, when the server refuses the subscription", async () => {
    browser.subscribe.mockResolvedValue({ status: "subscribed", subscription });
    api.subscribe.mockRejectedValue(
      new ApiError(503, "PUSH_NOT_CONFIGURED", "not set up"),
    );

    const { mutate } = run();

    await expect(mutate()).rejects.toMatchObject({
      code: "PUSH_NOT_CONFIGURED",
    });
    expect(browser.store).not.toHaveBeenCalled();
  });
});

describe("useRemovePushDevice", () => {
  const run = () => {
    const { result } = renderHook(() => useRemovePushDevice(), {
      wrapper: createQueryWrapper(),
    });
    return (id: string | null) => act(() => result.current.mutateAsync(id));
  };

  it("for THIS browser: unsubscribes it, forgets the id and removes the device on the server", async () => {
    browser.readId.mockReturnValue(device.id);

    await run()(device.id);

    expect(browser.unsubscribe).toHaveBeenCalledTimes(1);
    expect(browser.clearId).toHaveBeenCalledTimes(1);
    expect(api.remove).toHaveBeenCalledWith(device.id);
  });

  it("for ANOTHER device: only asks the server, and leaves this browser alone", async () => {
    browser.readId.mockReturnValue("some-other-id");

    await run()(device.id);

    expect(browser.unsubscribe).not.toHaveBeenCalled();
    expect(browser.clearId).not.toHaveBeenCalled();
    expect(api.remove).toHaveBeenCalledWith(device.id);
  });

  it("for a browser whose device it no longer remembers (null): only unsubscribes", async () => {
    await run()(null);

    expect(browser.unsubscribe).toHaveBeenCalledTimes(1);
    expect(api.remove).not.toHaveBeenCalled();
  });

  it("for THIS browser, a failing server call does not fail it: the browser is already off", async () => {
    browser.readId.mockReturnValue(device.id);
    api.remove.mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));

    await expect(run()(device.id)).resolves.toBeUndefined();
    expect(browser.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("for ANOTHER device, a failing server call is an error the card shows", async () => {
    api.remove.mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));

    await expect(run()(device.id)).rejects.toMatchObject({ status: 500 });
  });

  it("for ANOTHER device, a 404 is fine: it is already gone, which is what the person wanted", async () => {
    api.remove.mockRejectedValue(new ApiError(404, "NOT_FOUND", "gone"));

    await expect(run()(device.id)).resolves.toBeUndefined();
  });
});
