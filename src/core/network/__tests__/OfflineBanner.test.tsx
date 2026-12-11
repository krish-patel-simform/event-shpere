/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen } from "@testing-library/react";
import { OfflineBanner } from "../OfflineBanner";
import { ServerUnreachableProvider } from "../use-is-offline";

function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

describe("OfflineBanner", () => {
  it("shows nothing while there is a connection", () => {
    render(<OfflineBanner />);

    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
  });

  it("appears when the browser goes offline and goes away when it is back", () => {
    render(<OfflineBanner />);

    act(() => setBrowserOnline(false));
    expect(screen.getByText("You're offline")).toBeInTheDocument();

    act(() => setBrowserOnline(true));
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
  });

  it("appears when the server cannot be reached although the browser says it is online", () => {
    render(
      <ServerUnreachableProvider unreachable>
        <OfflineBanner />
      </ServerUnreachableProvider>,
    );

    expect(navigator.onLine).toBe(true);
    expect(screen.getByText("You're offline")).toBeInTheDocument();
  });

  it("says what still works, and the screen can say it in its own words", () => {
    setBrowserOnline(false);
    const { rerender } = render(<OfflineBanner />);
    expect(screen.getByText(/pages you have already opened/)).toBeVisible();

    rerender(<OfflineBanner>Logging in needs a connection.</OfflineBanner>);
    expect(screen.getByText("Logging in needs a connection.")).toBeVisible();
    expect(
      screen.queryByText(/pages you have already opened/),
    ).not.toBeInTheDocument();
  });

  it("is announced politely (role status), not as an alert that interrupts", () => {
    setBrowserOnline(false);
    render(<OfflineBanner />);

    expect(screen.getByRole("status")).toHaveTextContent("You're offline");
  });
});
