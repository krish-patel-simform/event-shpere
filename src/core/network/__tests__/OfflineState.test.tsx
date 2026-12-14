/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import OfflinePage from "@/app/offline/page";
import { OfflineState } from "../OfflineState";

describe("OfflineState", () => {
  it("says the user is offline by default", () => {
    render(<OfflineState />);

    expect(screen.getByText("You're offline")).toBeInTheDocument();
    expect(screen.getByText(/isn't saved on your device/)).toBeInTheDocument();
  });

  it("says what was never stored when it is told what the page is about, in words that fit one thing or many", () => {
    const { rerender } = render(<OfflineState subject="agenda" />);
    expect(
      screen.getByText(
        "Nothing of your agenda is saved on this device yet. Open this page once while you're online and it will be available offline.",
      ),
    ).toBeInTheDocument();

    rerender(<OfflineState subject="tickets" />);
    expect(
      screen.getByText(/Nothing of your tickets is saved on this device yet/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Pages you have already visited/),
    ).not.toBeInTheDocument();
  });

  it("keeps the same title with a subject", () => {
    render(<OfflineState subject="agenda" />);

    expect(screen.getByText("You're offline")).toBeInTheDocument();
  });

  it("a weak connection never uses the 'never stored' text: nothing says the data is missing, it is only slow", () => {
    render(<OfflineState reason="slow" subject="agenda" />);

    expect(screen.getByText("This is taking too long")).toBeInTheDocument();
    expect(
      screen.queryByText(/Nothing of your agenda/),
    ).not.toBeInTheDocument();
  });

  it("has a different message for a weak connection", () => {
    render(<OfflineState reason="slow" />);

    expect(screen.getByText("This is taking too long")).toBeInTheDocument();
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
  });

  it("shows whatever action it is given, and nothing when none is", () => {
    const { rerender } = render(<OfflineState />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);

    rerender(<OfflineState action={<button type="button">Do it</button>} />);
    expect(screen.getByRole("button", { name: "Do it" })).toBeInTheDocument();
  });

  it("is the SAME message the /offline page shows: they can never drift apart", () => {
    const inPlace = render(<OfflineState />);
    const inPlaceText = inPlace.container.textContent;
    inPlace.unmount();

    const page = render(<OfflinePage />);

    // The page adds only its one link ("Browse events") under the shared message.
    expect(page.container.textContent).toBe(`${inPlaceText}Browse events`);
  });
});
