/** @jest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { useOnReconnect } from "../use-on-reconnect";

function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

describe("useOnReconnect", () => {
  it("does not call while the browser stays online (a page that loads fine)", () => {
    const onReconnect = jest.fn();
    renderHook(() => useOnReconnect(onReconnect));

    expect(onReconnect).not.toHaveBeenCalled();
  });

  it("does not call when the browser goes offline", () => {
    const onReconnect = jest.fn();
    renderHook(() => useOnReconnect(onReconnect));

    act(() => setBrowserOnline(false));

    expect(onReconnect).not.toHaveBeenCalled();
  });

  it("calls once when the browser goes from offline back to online", () => {
    const onReconnect = jest.fn();
    renderHook(() => useOnReconnect(onReconnect));

    act(() => setBrowserOnline(false));
    act(() => setBrowserOnline(true));

    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it("calls every time the connection comes back", () => {
    const onReconnect = jest.fn();
    renderHook(() => useOnReconnect(onReconnect));

    for (let i = 0; i < 3; i++) {
      act(() => setBrowserOnline(false));
      act(() => setBrowserOnline(true));
    }

    expect(onReconnect).toHaveBeenCalledTimes(3);
  });

  it("counts a page that LOADED offline: the later return to online is a reconnect", () => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
    const onReconnect = jest.fn();
    renderHook(() => useOnReconnect(onReconnect));
    expect(onReconnect).not.toHaveBeenCalled();

    act(() => setBrowserOnline(true));

    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it("does not ask on a timer: however long it stays offline, nothing is called", () => {
    jest.useFakeTimers();
    const onReconnect = jest.fn();
    renderHook(() => useOnReconnect(onReconnect));
    act(() => setBrowserOnline(false));

    act(() => {
      jest.advanceTimersByTime(24 * 60 * 60 * 1000);
    });

    expect(onReconnect).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("calls the latest function, without needing to be set up again", () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = renderHook(({ fn }) => useOnReconnect(fn), {
      initialProps: { fn: first },
    });
    act(() => setBrowserOnline(false));

    rerender({ fn: second });
    act(() => setBrowserOnline(true));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
