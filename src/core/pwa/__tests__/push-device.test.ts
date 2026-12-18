/** @jest-environment jsdom */
import { baseApiService } from "../../api-client/base-api.service";
import {
  clearStoredDeviceId,
  detachThisPushDevice,
  isPushSupported,
  readStoredDeviceId,
  readThisBrowserPush,
  removeBrowserSubscription,
  storeDeviceId,
  subscribeThisBrowser,
  urlBase64ToUint8Array,
} from "../push-device";

jest.mock("../../api-client/base-api.service", () => ({
  baseApiService: { delete: jest.fn() },
}));
const mockDelete = jest.mocked(baseApiService.delete);

// jsdom has no service worker, PushManager or Notification, so a test installs fakes of them.
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/device-secret";
const KEYS = { p256dh: "p256dh-key", auth: "auth-key" };

function installBrowser({
  permission = "default" as NotificationPermission,
  requested = "granted" as NotificationPermission,
  hasWorker = true,
  existing = false,
}: {
  permission?: NotificationPermission;
  requested?: NotificationPermission;
  hasWorker?: boolean;
  existing?: boolean;
} = {}) {
  const subscription = {
    toJSON: jest.fn(() => ({ endpoint: ENDPOINT, keys: KEYS })),
    unsubscribe: jest.fn().mockResolvedValue(true),
  };
  const pushManager = {
    subscribe: jest.fn().mockResolvedValue(subscription),
    getSubscription: jest
      .fn()
      .mockResolvedValue(existing ? subscription : null),
  };
  const registration = { pushManager };
  const serviceWorker = {
    getRegistration: jest
      .fn()
      .mockResolvedValue(hasWorker ? registration : undefined),
    ready: Promise.resolve(registration),
  };
  const notification = {
    permission,
    requestPermission: jest.fn().mockResolvedValue(requested),
  };

  const define = (target: object, name: string, value: unknown) =>
    Object.defineProperty(target, name, { value, configurable: true });
  define(navigator, "serviceWorker", serviceWorker);
  define(window, "PushManager", function PushManager() {});
  define(window, "Notification", notification);

  return { subscription, pushManager, serviceWorker, notification };
}

function uninstallBrowser() {
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(window, "PushManager");
  Reflect.deleteProperty(window, "Notification");
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  mockDelete.mockResolvedValue({});
});
afterEach(() => {
  uninstallBrowser();
  jest.restoreAllMocks();
});

describe("urlBase64ToUint8Array", () => {
  it("decodes base64url text to bytes", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
  });

  it("understands the url-safe characters and missing padding", () => {
    // 251, 255 are "+/8=" in plain base64 and "-_8" in base64url.
    expect(Array.from(urlBase64ToUint8Array("-_8"))).toEqual([251, 255]);
  });
});

describe("the remembered device id", () => {
  it("is stored, read back and cleared", () => {
    expect(readStoredDeviceId()).toBeNull();

    storeDeviceId("device-1");
    expect(readStoredDeviceId()).toBe("device-1");

    clearStoredDeviceId();
    expect(readStoredDeviceId()).toBeNull();
  });

  it("does not break when the browser blocks storage", () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    jest.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    expect(readStoredDeviceId()).toBeNull();
    expect(() => storeDeviceId("device-1")).not.toThrow();
    expect(() => clearStoredDeviceId()).not.toThrow();
  });
});

describe("isPushSupported", () => {
  it("is false without a service worker, PushManager or Notification", () => {
    expect(isPushSupported()).toBe(false);
  });

  it("is true when the browser has all three", () => {
    installBrowser();

    expect(isPushSupported()).toBe(true);
  });
});

describe("subscribeThisBrowser", () => {
  it("answers unsupported, and asks for nothing, in a browser without web push", async () => {
    expect(await subscribeThisBrowser("AQID")).toEqual({
      status: "unsupported",
    });
  });

  it("answers no-worker WITHOUT asking permission when no service worker is registered", async () => {
    const { notification } = installBrowser({ hasWorker: false });

    expect(await subscribeThisBrowser("AQID")).toEqual({ status: "no-worker" });
    expect(notification.requestPermission).not.toHaveBeenCalled();
  });

  it("answers denied when the person blocks notifications, and does not subscribe", async () => {
    const { pushManager } = installBrowser({ requested: "denied" });

    expect(await subscribeThisBrowser("AQID")).toEqual({ status: "denied" });
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("answers dismissed when the person closes the prompt without choosing", async () => {
    const { pushManager } = installBrowser({ requested: "default" });

    expect(await subscribeThisBrowser("AQID")).toEqual({
      status: "dismissed",
    });
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("subscribes with the public key (as bytes, visible-only) and returns the address and keys", async () => {
    const { pushManager, notification } = installBrowser();

    const outcome = await subscribeThisBrowser("AQID");

    expect(notification.requestPermission).toHaveBeenCalledTimes(1);
    const [options] = pushManager.subscribe.mock.calls[0];
    expect(options.userVisibleOnly).toBe(true);
    expect(Array.from(options.applicationServerKey as Uint8Array)).toEqual([
      1, 2, 3,
    ]);
    expect(outcome).toEqual({
      status: "subscribed",
      subscription: { endpoint: ENDPOINT, keys: KEYS },
    });
  });

  it("drops a subscription made with another public key and subscribes again", async () => {
    const { pushManager, subscription } = installBrowser({ existing: true });
    pushManager.subscribe
      .mockRejectedValueOnce(
        new DOMException("key differs", "InvalidStateError"),
      )
      .mockResolvedValueOnce(subscription);

    const outcome = await subscribeThisBrowser("AQID");

    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(2);
    expect(outcome.status).toBe("subscribed");
  });

  it("does not hide any other failure of the browser", async () => {
    const { pushManager } = installBrowser();
    pushManager.subscribe.mockRejectedValue(new Error("push service down"));

    await expect(subscribeThisBrowser("AQID")).rejects.toThrow(
      "push service down",
    );
  });

  it("refuses a subscription that came without its keys", async () => {
    const { subscription } = installBrowser();
    subscription.toJSON.mockReturnValue({ endpoint: ENDPOINT } as never);

    await expect(subscribeThisBrowser("AQID")).rejects.toThrow(/keys/);
  });
});

describe("readThisBrowserPush", () => {
  it("says unsupported in a browser without web push", async () => {
    expect(await readThisBrowserPush()).toEqual({
      supported: false,
      workerActive: false,
      permission: "default",
      subscribed: false,
      deviceId: null,
    });
  });

  it("says what the browser holds: permission, subscription and the remembered device", async () => {
    installBrowser({ permission: "granted", existing: true });
    storeDeviceId("device-1");

    expect(await readThisBrowserPush()).toEqual({
      supported: true,
      workerActive: true,
      permission: "granted",
      subscribed: true,
      deviceId: "device-1",
    });
  });

  it("says the worker is not running when none is registered", async () => {
    installBrowser({ hasWorker: false });

    expect(await readThisBrowserPush()).toMatchObject({
      supported: true,
      workerActive: false,
      subscribed: false,
    });
  });
});

describe("removeBrowserSubscription", () => {
  it("unsubscribes the browser", async () => {
    const { subscription } = installBrowser({ existing: true });

    await removeBrowserSubscription();

    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the browser has no subscription", async () => {
    installBrowser();

    await expect(removeBrowserSubscription()).resolves.toBeUndefined();
  });

  it("never throws, even when the browser refuses", async () => {
    const { subscription } = installBrowser({ existing: true });
    subscription.unsubscribe.mockRejectedValue(new Error("refused"));

    await expect(removeBrowserSubscription()).resolves.toBeUndefined();
  });
});

describe("detachThisPushDevice (used by the logout)", () => {
  it("unsubscribes the browser, forgets the id and asks the server to remove the device", async () => {
    const { subscription } = installBrowser({ existing: true });
    storeDeviceId("device-1");

    await detachThisPushDevice();

    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(readStoredDeviceId()).toBeNull();
    expect(mockDelete).toHaveBeenCalledWith("/me/push-subscriptions/device-1", {
      timeout: 3000,
    });
  });

  it("asks the server nothing when this browser has no remembered device", async () => {
    installBrowser({ existing: true });

    await detachThisPushDevice();

    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("does nothing in a browser without web push", async () => {
    await expect(detachThisPushDevice()).resolves.toBeUndefined();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("never throws: a logout must always go ahead, even when the server cannot be reached", async () => {
    installBrowser({ existing: true });
    storeDeviceId("device-1");
    mockDelete.mockRejectedValue(new Error("offline"));

    await expect(detachThisPushDevice()).resolves.toBeUndefined();
    expect(readStoredDeviceId()).toBeNull();
  });
});
