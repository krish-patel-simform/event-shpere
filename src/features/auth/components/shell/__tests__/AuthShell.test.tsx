/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen } from "@testing-library/react";
import { AuthShell } from "../AuthShell";

function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

function renderShell() {
  render(
    <AuthShell panel={<p>Brand panel</p>}>
      <p>The form</p>
    </AuthShell>,
  );
}

describe("AuthShell offline notice (the auth screens have no signed-in shell)", () => {
  it("shows no notice while there is a connection", () => {
    renderShell();

    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
  });

  it("says logging in and signing up need a connection when the browser is offline", () => {
    renderShell();

    act(() => setBrowserOnline(false));

    expect(screen.getByRole("status")).toHaveTextContent("You're offline");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Logging in, signing up and resetting a password all need a connection.",
    );
    // The form stays: the notice explains, it does not take the screen away.
    expect(screen.getByText("The form")).toBeVisible();
  });

  it("goes away when the connection is back", () => {
    renderShell();
    act(() => setBrowserOnline(false));

    act(() => setBrowserOnline(true));

    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
  });
});
