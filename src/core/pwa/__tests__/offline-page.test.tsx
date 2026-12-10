/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import OfflinePage from "@/app/offline/page";

describe("/offline page (shown by the service worker when a navigation fails)", () => {
  it("says the user is offline and explains why the page cannot open", () => {
    render(<OfflinePage />);

    expect(screen.getByText("You're offline")).toBeInTheDocument();
    expect(screen.getByText(/isn't saved on your device/)).toBeInTheDocument();
  });

  it("offers a way back to the event list", () => {
    render(<OfflinePage />);

    expect(screen.getByRole("link", { name: "Browse events" })).toHaveAttribute(
      "href",
      "/events",
    );
  });
});
