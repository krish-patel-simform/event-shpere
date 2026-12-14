/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { NeedsConnectionNote } from "../NeedsConnectionNote";
import { ServerUnreachableProvider, useIsOffline } from "../use-is-offline";

function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

describe("useIsOffline", () => {
  it("is false while the browser is online and nothing says the server is unreachable", () => {
    const { result } = renderHook(() => useIsOffline());

    expect(result.current).toBe(false);
  });

  it("follows the browser going offline and coming back", () => {
    const { result } = renderHook(() => useIsOffline());

    act(() => setBrowserOnline(false));
    expect(result.current).toBe(true);

    act(() => setBrowserOnline(true));
    expect(result.current).toBe(false);
  });

  it("is true when the shell found the server unreachable, though the browser says online", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ServerUnreachableProvider unreachable>
        {children}
      </ServerUnreachableProvider>
    );

    const { result } = renderHook(() => useIsOffline(), { wrapper });

    expect(navigator.onLine).toBe(true);
    expect(result.current).toBe(true);
  });

  it("is false when the shell says the server answers", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ServerUnreachableProvider unreachable={false}>
        {children}
      </ServerUnreachableProvider>
    );

    const { result } = renderHook(() => useIsOffline(), { wrapper });

    expect(result.current).toBe(false);
  });
});

describe("NeedsConnectionNote", () => {
  it("renders nothing while online", () => {
    const { container } = render(<NeedsConnectionNote action="register" />);

    expect(container).toBeEmptyDOMElement();
  });

  it("names the action while offline, and goes away when the connection returns", () => {
    render(<NeedsConnectionNote action="register" />);

    act(() => setBrowserOnline(false));
    expect(
      screen.getByText("You're offline. Reconnect to register."),
    ).toBeInTheDocument();

    act(() => setBrowserOnline(true));
    expect(screen.queryByText(/You're offline/)).toBeNull();
  });

  it("has a general wording when no action is given", () => {
    render(<NeedsConnectionNote />);

    act(() => setBrowserOnline(false));

    expect(
      screen.getByText("You're offline. This needs a connection."),
    ).toBeInTheDocument();
  });
});
