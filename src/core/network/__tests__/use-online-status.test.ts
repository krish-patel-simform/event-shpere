/** @jest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { useOnlineStatus } from "../use-online-status";

function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

describe("useOnlineStatus", () => {
  it("is true while the browser says it is online", () => {
    const { result } = renderHook(() => useOnlineStatus());

    expect(result.current).toBe(true);
  });

  it("follows the browser going offline and coming back, without a reload", () => {
    const { result } = renderHook(() => useOnlineStatus());

    act(() => setBrowserOnline(false));
    expect(result.current).toBe(false);

    act(() => setBrowserOnline(true));
    expect(result.current).toBe(true);
  });

  it("is already false when the page opens while the browser is offline", () => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });

    const { result } = renderHook(() => useOnlineStatus());

    expect(result.current).toBe(false);
  });

  it("stops listening when the component goes away", () => {
    const remove = jest.spyOn(window, "removeEventListener");
    const { unmount } = renderHook(() => useOnlineStatus());

    unmount();

    expect(remove).toHaveBeenCalledWith("online", expect.any(Function));
    expect(remove).toHaveBeenCalledWith("offline", expect.any(Function));
    remove.mockRestore();
  });
});
