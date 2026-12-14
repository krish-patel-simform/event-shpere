/** @jest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import {
  createInstallPromptStore,
  type BeforeInstallPromptEvent,
  type InstallPromptStore,
} from "../install-prompt-store";
import { useInstallPrompt } from "../use-install-prompt";

function installEvent() {
  const event = new Event("beforeinstallprompt", {
    cancelable: true,
  }) as BeforeInstallPromptEvent;
  event.prompt = jest.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome: "accepted" });
  return event;
}

let store: InstallPromptStore | undefined;

afterEach(() => {
  store?.dispose();
  store = undefined;
  Reflect.deleteProperty(window, "matchMedia");
  Reflect.deleteProperty(window.navigator, "userAgent");
});

describe("useInstallPrompt", () => {
  it("is hidden until the browser offers installing", () => {
    store = createInstallPromptStore(window);

    const { result } = renderHook(() => useInstallPrompt(store));

    expect(result.current.mode).toBe("hidden");
  });

  it("switches to prompt when the browser offers installing", () => {
    store = createInstallPromptStore(window);
    const { result } = renderHook(() => useInstallPrompt(store));

    act(() => {
      window.dispatchEvent(installEvent());
    });

    expect(result.current.mode).toBe("prompt");
  });

  it("install() opens the browser dialog, and the button goes away afterwards", async () => {
    store = createInstallPromptStore(window);
    const event = installEvent();
    const { result } = renderHook(() => useInstallPrompt(store));
    act(() => {
      window.dispatchEvent(event);
    });

    await act(async () => {
      await result.current.install();
    });

    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(result.current.mode).toBe("hidden");
  });

  it("is ios on an iPhone, where the browser sends no install event", () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    });
    store = createInstallPromptStore(window);

    const { result } = renderHook(() => useInstallPrompt(store));

    expect(result.current.mode).toBe("ios");
  });

  it("is hidden once the app is installed, even on iOS", () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    });
    store = createInstallPromptStore(window);
    const { result } = renderHook(() => useInstallPrompt(store));

    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });

    expect(result.current.mode).toBe("hidden");
  });

  it("is hidden, and install() does nothing, when there is no store (server)", async () => {
    const { result } = renderHook(() => useInstallPrompt(null));

    expect(result.current.mode).toBe("hidden");
    await expect(result.current.install()).resolves.toBe("unavailable");
  });
});
