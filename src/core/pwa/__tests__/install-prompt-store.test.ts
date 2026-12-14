/** @jest-environment jsdom */
import {
  createInstallPromptStore,
  type BeforeInstallPromptEvent,
  type InstallPromptStore,
} from "../install-prompt-store";

/** What Chrome fires when the app can be installed. */
function installEvent(outcome: "accepted" | "dismissed" = "accepted") {
  const event = new Event("beforeinstallprompt", {
    cancelable: true,
  }) as BeforeInstallPromptEvent;
  event.prompt = jest.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

/** jsdom has no matchMedia. Returns a function that simulates the display mode changing. */
function mockDisplayMode(standalone: boolean) {
  const changeListeners: (() => void)[] = [];
  let matches = standalone;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: () => ({
      get matches() {
        return matches;
      },
      addEventListener: (_type: string, listener: () => void) =>
        changeListeners.push(listener),
      removeEventListener: () => {},
    }),
  });
  return (next: boolean) => {
    matches = next;
    changeListeners.forEach((listener) => listener());
  };
}

const FAKED_NAVIGATOR_PROPS = ["userAgent", "platform", "maxTouchPoints"];

function fakeNavigator(values: {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}) {
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(window.navigator, key, {
      configurable: true,
      value,
    });
  }
}

let store: InstallPromptStore;

afterEach(() => {
  store?.dispose();
  Reflect.deleteProperty(window, "matchMedia");
  for (const key of FAKED_NAVIGATOR_PROPS) {
    Reflect.deleteProperty(window.navigator, key);
  }
});

describe("install prompt store", () => {
  it("starts with nothing to install on a normal desktop browser", () => {
    store = createInstallPromptStore(window);

    expect(store.getSnapshot()).toEqual({
      deferredPrompt: null,
      isInstalled: false,
      isIos: false,
    });
  });

  it("keeps the browser's install event and stops the browser's own prompt", () => {
    store = createInstallPromptStore(window);
    const event = installEvent();

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(store.getSnapshot().deferredPrompt).toBe(event);
  });

  it("tells subscribers when the state changes, and stops after unsubscribe", () => {
    store = createInstallPromptStore(window);
    const listener = jest.fn();
    const unsubscribe = store.subscribe(listener);

    window.dispatchEvent(installEvent());
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    window.dispatchEvent(installEvent());
    expect(listener).toHaveBeenCalledTimes(1);
  });

  describe("install()", () => {
    it("opens the browser dialog and returns what the user chose", async () => {
      store = createInstallPromptStore(window);
      const event = installEvent("accepted");
      window.dispatchEvent(event);

      await expect(store.install()).resolves.toBe("accepted");
      expect(event.prompt).toHaveBeenCalledTimes(1);
    });

    it("returns dismissed when the user closes the dialog", async () => {
      store = createInstallPromptStore(window);
      window.dispatchEvent(installEvent("dismissed"));

      await expect(store.install()).resolves.toBe("dismissed");
    });

    it("uses the saved event only once", async () => {
      store = createInstallPromptStore(window);
      const event = installEvent();
      window.dispatchEvent(event);

      await store.install();

      expect(store.getSnapshot().deferredPrompt).toBeNull();
      await expect(store.install()).resolves.toBe("unavailable");
      expect(event.prompt).toHaveBeenCalledTimes(1);
    });

    it("is unavailable when the browser never offered installing", async () => {
      store = createInstallPromptStore(window);

      await expect(store.install()).resolves.toBe("unavailable");
    });

    it("is unavailable, and does not throw, when the browser refuses to open the dialog", async () => {
      store = createInstallPromptStore(window);
      const event = installEvent();
      event.prompt = jest.fn().mockRejectedValue(new Error("not allowed"));
      window.dispatchEvent(event);

      await expect(store.install()).resolves.toBe("unavailable");
    });
  });

  describe("installed detection", () => {
    it("is installed when the app starts in its own window", () => {
      mockDisplayMode(true);
      store = createInstallPromptStore(window);

      expect(store.getSnapshot().isInstalled).toBe(true);
    });

    it("is installed after the appinstalled event, and drops the saved event", () => {
      store = createInstallPromptStore(window);
      window.dispatchEvent(installEvent());

      window.dispatchEvent(new Event("appinstalled"));

      expect(store.getSnapshot()).toMatchObject({
        isInstalled: true,
        deferredPrompt: null,
      });
    });

    it("follows the display mode when it changes while the page is open", () => {
      const changeDisplayMode = mockDisplayMode(false);
      store = createInstallPromptStore(window);
      expect(store.getSnapshot().isInstalled).toBe(false);

      changeDisplayMode(true);

      expect(store.getSnapshot().isInstalled).toBe(true);
    });
  });

  describe("iOS detection", () => {
    it("detects an iPhone", () => {
      fakeNavigator({
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      });
      store = createInstallPromptStore(window);

      expect(store.getSnapshot().isIos).toBe(true);
    });

    it("detects an iPad that says it is a Mac, because it has a touch screen", () => {
      fakeNavigator({
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        platform: "MacIntel",
        maxTouchPoints: 5,
      });
      store = createInstallPromptStore(window);

      expect(store.getSnapshot().isIos).toBe(true);
    });

    it("does not mistake a real Mac (no touch screen) for an iPad", () => {
      fakeNavigator({
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        platform: "MacIntel",
        maxTouchPoints: 0,
      });
      store = createInstallPromptStore(window);

      expect(store.getSnapshot().isIos).toBe(false);
    });
  });

  it("stops listening after dispose", () => {
    store = createInstallPromptStore(window);
    store.dispose();

    window.dispatchEvent(installEvent());

    expect(store.getSnapshot().deferredPrompt).toBeNull();
  });
});
